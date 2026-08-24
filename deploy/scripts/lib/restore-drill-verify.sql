CREATE TEMP TABLE restore_drill_expectations (
  run_id text NOT NULL,
  jwt_sha256 text NOT NULL,
  jwt_expiry text NOT NULL,
  migration_count bigint NOT NULL,
  migration_latest_version text NOT NULL,
  draw_results_count bigint NOT NULL,
  draw_result_tiers_count bigint NOT NULL,
  profiles_count bigint NOT NULL,
  draw_games_count bigint NOT NULL,
  notifications_count bigint NOT NULL,
  user_draw_journal_count bigint NOT NULL
) ON COMMIT DROP;

INSERT INTO restore_drill_expectations VALUES (
  :'expected_run_id',
  :'expected_jwt_sha256',
  :'expected_jwt_expiry',
  :expected_migration_count,
  :'expected_migration_latest_version',
  :expected_draw_results_count,
  :expected_draw_result_tiers_count,
  :expected_profiles_count,
  :expected_draw_games_count,
  :expected_notifications_count,
  :expected_user_draw_journal_count
);

DO $$
DECLARE
  expected restore_drill_expectations%ROWTYPE;
  required_schema text;
  required_role text;
  required_extension text;
  excluded_table text;
  counted_table text;
  expected_count bigint;
  actual_count bigint;
  actual_latest_version text;
BEGIN
  SELECT * INTO expected FROM restore_drill_expectations;

  IF current_database() <> 'postgres' THEN RAISE EXCEPTION 'restore_drill_wrong_database'; END IF;
  IF current_setting('predikta.restore_drill_run_id', true) IS DISTINCT FROM expected.run_id THEN RAISE EXCEPTION 'restore_drill_wrong_run_marker'; END IF;
  IF current_setting('cron.database_name', true) IS DISTINCT FROM 'postgres' THEN RAISE EXCEPTION 'restore_drill_wrong_cron_database'; END IF;
  IF current_setting('cron.launch_active_jobs', true) IS DISTINCT FROM 'off' THEN RAISE EXCEPTION 'restore_drill_cron_jobs_enabled'; END IF;
  IF current_setting('predikta.restore_drill_jwt_sha256', true) IS NULL OR current_setting('predikta.restore_drill_jwt_sha256', true) !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'restore_drill_invalid_jwt_marker'; END IF;
  IF coalesce(encode(digest(current_setting('app.settings.jwt_secret', true), 'sha256'), 'hex'), '') IS DISTINCT FROM current_setting('predikta.restore_drill_jwt_sha256', true) THEN RAISE EXCEPTION 'restore_drill_jwt_secret_mismatch'; END IF;
  IF current_setting('predikta.restore_drill_jwt_sha256', true) IS DISTINCT FROM expected.jwt_sha256 THEN RAISE EXCEPTION 'restore_drill_jwt_hash_mismatch'; END IF;
  IF current_setting('app.settings.jwt_exp', true) IS DISTINCT FROM expected.jwt_expiry THEN RAISE EXCEPTION 'restore_drill_jwt_expiry_mismatch'; END IF;

  FOREACH required_schema IN ARRAY ARRAY['public', 'auth', 'storage', '_realtime', 'extensions', 'supabase_functions', 'vault', 'net', 'supabase_migrations'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = required_schema) THEN RAISE EXCEPTION 'restore_drill_schema_missing'; END IF;
  END LOOP;
  FOREACH required_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role', 'authenticator', 'supabase_admin', 'supabase_auth_admin', 'supabase_storage_admin', 'supabase_functions_admin', 'pgbouncer'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = required_role) THEN RAISE EXCEPTION 'restore_drill_role_missing'; END IF;
  END LOOP;
  IF NOT pg_has_role('authenticator', 'anon', 'member') OR NOT pg_has_role('authenticator', 'authenticated', 'member') OR NOT pg_has_role('authenticator', 'service_role', 'member') THEN RAISE EXCEPTION 'restore_drill_authenticator_membership_missing'; END IF;
  FOREACH required_extension IN ARRAY ARRAY['pg_cron', 'pg_graphql', 'pg_net', 'pg_stat_statements', 'pgcrypto', 'pgjwt', 'plpgsql', 'supabase_vault', 'uuid-ossp'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = required_extension) THEN RAISE EXCEPTION 'restore_drill_extension_missing'; END IF;
  END LOOP;
  IF to_regclass('public.profiles') IS NULL OR to_regclass('public.notifications') IS NULL OR to_regclass('public.user_draw_journal') IS NULL OR to_regclass('public.draw_games') IS NULL OR to_regclass('public.draw_results') IS NULL OR to_regclass('public.draw_result_tiers') IS NULL OR to_regclass('public.app_settings') IS NULL OR to_regclass('public.auth_providers') IS NULL OR to_regclass('public.audit_logs') IS NULL OR to_regclass('auth.users') IS NULL OR to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL OR to_regclass('supabase_migrations.schema_migrations') IS NULL THEN RAISE EXCEPTION 'restore_drill_table_missing'; END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'user_roles' AND t.tgname = 'trg_prevent_last_super_admin_loss' AND t.tgenabled = 'O') THEN RAISE EXCEPTION 'restore_drill_super_admin_trigger_missing'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'auth_providers' AND t.tgname = 'trg_prevent_last_auth_provider_disabled' AND t.tgenabled = 'O') THEN RAISE EXCEPTION 'restore_drill_auth_provider_trigger_missing'; END IF;
  IF has_table_privilege('authenticated', 'public.audit_logs', 'INSERT') THEN RAISE EXCEPTION 'restore_drill_audit_insert_granted'; END IF;
  IF has_table_privilege('anon', 'public.audit_logs', 'INSERT') THEN RAISE EXCEPTION 'restore_drill_anon_audit_insert_granted'; END IF;
  FOREACH counted_table IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF NOT has_schema_privilege(counted_table, 'public', 'USAGE') THEN RAISE EXCEPTION 'restore_drill_public_usage_missing'; END IF;
  END LOOP;
  FOREACH counted_table IN ARRAY ARRAY['profiles', 'notifications', 'user_draw_journal', 'audit_logs'] LOOP
    IF NOT has_table_privilege('service_role', format('public.%I', counted_table), 'SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'restore_drill_service_role_acl_missing'; END IF;
  END LOOP;
  FOREACH counted_table IN ARRAY ARRAY['profiles', 'notifications', 'user_draw_journal'] LOOP
    IF NOT has_table_privilege('authenticated', format('public.%I', counted_table), 'SELECT') THEN RAISE EXCEPTION 'restore_drill_authenticated_select_missing'; END IF;
  END LOOP;
  IF NOT has_table_privilege('supabase_auth_admin', 'auth.users', 'SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'restore_drill_auth_admin_acl_missing'; END IF;
  FOREACH counted_table IN ARRAY ARRAY['buckets', 'objects'] LOOP
    IF NOT has_table_privilege('supabase_storage_admin', format('storage.%I', counted_table), 'SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'restore_drill_storage_admin_acl_missing'; END IF;
  END LOOP;

  FOREACH counted_table IN ARRAY ARRAY['profiles', 'notifications', 'user_draw_journal'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = counted_table AND c.relrowsecurity) THEN RAISE EXCEPTION 'restore_drill_rls_disabled'; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = counted_table AND (SELECT oid FROM pg_roles WHERE rolname = 'authenticated') = ANY(p.polroles) AND (coalesce(pg_get_expr(p.polqual, p.polrelid), '') ILIKE '%auth.uid%' OR coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ILIKE '%auth.uid%')) THEN RAISE EXCEPTION 'restore_drill_owner_policy_missing'; END IF;
  END LOOP;

  FOREACH excluded_table IN ARRAY ARRAY['app_releases', 'audit_logs', 'backup_catalog', 'connection_profiles_meta', 'migration_jobs', 'restore_jobs'] LOOP
    IF to_regclass(format('public.%I', excluded_table)) IS NULL THEN RAISE EXCEPTION 'restore_drill_excluded_table_missing'; END IF;
    EXECUTE format('SELECT count(*) FROM public.%I', excluded_table) INTO actual_count;
    IF actual_count <> 0 THEN RAISE EXCEPTION 'restore_drill_excluded_table_not_empty'; END IF;
  END LOOP;

  SELECT count(*), coalesce(max(version), '') INTO actual_count, actual_latest_version FROM supabase_migrations.schema_migrations;
  IF actual_count <> expected.migration_count OR actual_latest_version <> expected.migration_latest_version THEN RAISE EXCEPTION 'restore_drill_migration_history_mismatch'; END IF;

  FOREACH counted_table IN ARRAY ARRAY['draw_results', 'draw_result_tiers', 'profiles', 'draw_games', 'notifications', 'user_draw_journal'] LOOP
    expected_count := CASE counted_table
      WHEN 'draw_results' THEN expected.draw_results_count
      WHEN 'draw_result_tiers' THEN expected.draw_result_tiers_count
      WHEN 'profiles' THEN expected.profiles_count
      WHEN 'draw_games' THEN expected.draw_games_count
      WHEN 'notifications' THEN expected.notifications_count
      WHEN 'user_draw_journal' THEN expected.user_draw_journal_count
    END;
    EXECUTE format('SELECT count(*) FROM public.%I', counted_table) INTO actual_count;
    IF actual_count <> expected_count THEN RAISE EXCEPTION 'restore_drill_record_count_mismatch'; END IF;
  END LOOP;
END;
$$;
