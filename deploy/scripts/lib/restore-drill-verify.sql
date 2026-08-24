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
  required_privilege text;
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

  IF NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'user_roles' AND t.tgname = 'trg_prevent_last_super_admin_loss' AND t.tgenabled IN ('O', 'A') AND t.tgfoid = 'public.prevent_last_super_admin_loss()'::regprocedure) THEN RAISE EXCEPTION 'restore_drill_super_admin_trigger_missing'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'auth_providers' AND t.tgname = 'trg_prevent_last_auth_provider_disabled' AND t.tgenabled IN ('O', 'A') AND t.tgfoid = 'public.prevent_last_auth_provider_disabled()'::regprocedure) THEN RAISE EXCEPTION 'restore_drill_auth_provider_trigger_missing'; END IF;
  IF position('pg_advisory_xact_lock(84224001)' IN pg_get_functiondef('public.prevent_last_super_admin_loss()'::regprocedure)) = 0 THEN RAISE EXCEPTION 'restore_drill_super_admin_guard_not_serialized'; END IF;
  IF position('pg_advisory_xact_lock(84224002)' IN pg_get_functiondef('public.prevent_last_auth_provider_disabled()'::regprocedure)) = 0 THEN RAISE EXCEPTION 'restore_drill_auth_provider_guard_not_serialized'; END IF;
  IF has_table_privilege('authenticated', 'public.audit_logs', 'INSERT') THEN RAISE EXCEPTION 'restore_drill_audit_insert_granted'; END IF;
  IF has_table_privilege('anon', 'public.audit_logs', 'INSERT') THEN RAISE EXCEPTION 'restore_drill_anon_audit_insert_granted'; END IF;
  FOREACH counted_table IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF NOT has_schema_privilege(counted_table, 'public', 'USAGE') THEN RAISE EXCEPTION 'restore_drill_public_usage_missing'; END IF;
  END LOOP;
  FOREACH counted_table IN ARRAY ARRAY['profiles', 'notifications', 'user_draw_journal', 'audit_logs'] LOOP
    FOREACH required_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF NOT has_table_privilege('service_role', format('public.%I', counted_table), required_privilege) THEN RAISE EXCEPTION 'restore_drill_service_role_acl_missing'; END IF;
    END LOOP;
  END LOOP;
  FOREACH counted_table IN ARRAY ARRAY['profiles', 'notifications', 'user_draw_journal'] LOOP
    IF NOT has_table_privilege('authenticated', format('public.%I', counted_table), 'SELECT') THEN RAISE EXCEPTION 'restore_drill_authenticated_select_missing'; END IF;
  END LOOP;
  FOREACH required_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
    IF NOT has_table_privilege('supabase_auth_admin', 'auth.users', required_privilege) THEN RAISE EXCEPTION 'restore_drill_auth_admin_acl_missing'; END IF;
  END LOOP;
  FOREACH counted_table IN ARRAY ARRAY['buckets', 'objects'] LOOP
    FOREACH required_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF NOT has_table_privilege('supabase_storage_admin', format('storage.%I', counted_table), required_privilege) THEN RAISE EXCEPTION 'restore_drill_storage_admin_acl_missing'; END IF;
    END LOOP;
  END LOOP;

  FOREACH counted_table IN ARRAY ARRAY['profiles', 'notifications', 'user_draw_journal'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = counted_table AND c.relrowsecurity) THEN RAISE EXCEPTION 'restore_drill_rls_disabled'; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = counted_table AND (SELECT oid FROM pg_roles WHERE rolname = 'authenticated') = ANY(p.polroles) AND (coalesce(pg_get_expr(p.polqual, p.polrelid), '') ILIKE '%auth.uid%' OR coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ILIKE '%auth.uid%')) THEN RAISE EXCEPTION 'restore_drill_owner_policy_missing'; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'audit_logs' AND p.polcmd IN ('a', '*') AND (0 = ANY(p.polroles) OR (SELECT oid FROM pg_roles WHERE rolname = 'authenticated') = ANY(p.polroles))) THEN RAISE EXCEPTION 'restore_drill_audit_insert_policy_present'; END IF;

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

BEGIN;

DO $$
DECLARE
  fixture_user_a uuid := '9e2f9c8a-2c8e-4b04-9d9a-000000000001';
  fixture_user_b uuid := '9e2f9c8a-2c8e-4b04-9d9a-000000000002';
  fixture_user_c uuid := '9e2f9c8a-2c8e-4b04-9d9a-000000000008';
  fixture_game uuid := '9e2f9c8a-2c8e-4b04-9d9a-000000000003';
  fixture_provider_a uuid := '9e2f9c8a-2c8e-4b04-9d9a-000000000004';
  fixture_provider_b uuid := '9e2f9c8a-2c8e-4b04-9d9a-000000000005';
  fixture_super_admin_b uuid := '9e2f9c8a-2c8e-4b04-9d9a-000000000006';
  fixture_super_admin_c uuid := '9e2f9c8a-2c8e-4b04-9d9a-000000000007';
  rows_affected integer;
  visible_rows integer;
BEGIN
  INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  VALUES
    (fixture_user_a, 'authenticated', 'authenticated', 'restore-drill-a@example.invalid', '{}', '{}', now(), now()),
    (fixture_user_b, 'authenticated', 'authenticated', 'restore-drill-b@example.invalid', '{}', '{}', now(), now()),
    (fixture_user_c, 'authenticated', 'authenticated', 'restore-drill-c@example.invalid', '{}', '{}', now(), now());
  INSERT INTO public.draw_games (id, key, name, main_numbers_count, main_numbers_max)
  VALUES (fixture_game, 'restore_drill_fixture', 'Restore drill fixture', 5, 50);
  INSERT INTO public.notifications (user_id, title) VALUES
    (fixture_user_a, 'restore-drill-a'),
    (fixture_user_b, 'restore-drill-b');
  INSERT INTO public.user_draw_journal (user_id, game_id, title, main_numbers) VALUES
    (fixture_user_a, fixture_game, 'restore-drill-a', ARRAY[1, 2, 3, 4, 5]),
    (fixture_user_b, fixture_game, 'restore-drill-b', ARRAY[1, 2, 3, 4, 5]);

  INSERT INTO public.auth_providers (id, provider_name, provider_type, is_enabled) VALUES
    (fixture_provider_a, 'restore-drill-provider-a', 'email', true),
    (fixture_provider_b, 'restore-drill-provider-b', 'email', true);
  UPDATE public.auth_providers SET is_enabled = false WHERE id NOT IN (fixture_provider_a, fixture_provider_b) AND is_enabled;
  UPDATE public.auth_providers SET is_enabled = false WHERE id = fixture_provider_b;
  BEGIN
    UPDATE public.auth_providers SET is_enabled = false WHERE id = fixture_provider_a;
    RAISE EXCEPTION 'restore_drill_last_auth_provider_not_protected';
  EXCEPTION WHEN others THEN
    IF SQLERRM <> 'Nie można wyłączyć ostatniej aktywnej metody logowania' THEN RAISE; END IF;
  END;
  BEGIN
    DELETE FROM public.auth_providers WHERE id = fixture_provider_a;
    RAISE EXCEPTION 'restore_drill_last_auth_provider_not_protected';
  EXCEPTION WHEN others THEN
    IF SQLERRM <> 'Nie można usunąć ostatniej aktywnej metody logowania' THEN RAISE; END IF;
  END;

  INSERT INTO public.user_roles (id, user_id, role) VALUES
    (fixture_super_admin_b, fixture_user_b, 'super_admin'),
    (fixture_super_admin_c, fixture_user_c, 'super_admin');
  DELETE FROM public.user_roles WHERE role = 'super_admin' AND id NOT IN (fixture_super_admin_b, fixture_super_admin_c);
  DELETE FROM public.user_roles WHERE id = fixture_super_admin_c;
  BEGIN
    DELETE FROM public.user_roles WHERE id = fixture_super_admin_b;
    RAISE EXCEPTION 'restore_drill_last_super_admin_not_protected';
  EXCEPTION WHEN others THEN
    IF SQLERRM <> 'Nie można usunąć ostatniego super_admina' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.user_roles SET role = 'admin' WHERE id = fixture_super_admin_b;
    RAISE EXCEPTION 'restore_drill_last_super_admin_not_protected';
  EXCEPTION WHEN others THEN
    IF SQLERRM <> 'Nie można zmienić roli ostatniego super_admina' THEN RAISE; END IF;
  END;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', fixture_user_a::text, true);

  SELECT count(*) INTO visible_rows FROM public.profiles WHERE user_id = fixture_user_a;
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_profile_unavailable'; END IF;
  SELECT count(*) INTO visible_rows FROM public.profiles WHERE user_id = fixture_user_b;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  UPDATE public.profiles SET first_name = 'restore-drill-a' WHERE user_id = fixture_user_a;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_profile_mutation_denied'; END IF;
  UPDATE public.profiles SET first_name = 'restore-drill-b' WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  DELETE FROM public.profiles WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  BEGIN
    INSERT INTO public.profiles (user_id) VALUES (fixture_user_b) ON CONFLICT (user_id) DO NOTHING;
    RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
  END;

  SELECT count(*) INTO visible_rows FROM public.notifications WHERE user_id = fixture_user_a;
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_notification_unavailable'; END IF;
  SELECT count(*) INTO visible_rows FROM public.notifications WHERE user_id = fixture_user_b;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  UPDATE public.notifications SET is_read = true WHERE user_id = fixture_user_a;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_notification_mutation_denied'; END IF;
  UPDATE public.notifications SET is_read = true WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  DELETE FROM public.notifications WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  BEGIN
    INSERT INTO public.notifications (user_id, title) VALUES (fixture_user_b, 'restore-drill-regular-cross-user');
    RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
  END;

  SELECT count(*) INTO visible_rows FROM public.user_draw_journal WHERE user_id = fixture_user_a;
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_journal_unavailable'; END IF;
  SELECT count(*) INTO visible_rows FROM public.user_draw_journal WHERE user_id = fixture_user_b;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  UPDATE public.user_draw_journal SET title = 'restore-drill-a-updated' WHERE user_id = fixture_user_a;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_journal_mutation_denied'; END IF;
  UPDATE public.user_draw_journal SET title = 'restore-drill-b-updated' WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  DELETE FROM public.user_draw_journal WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  BEGIN
    INSERT INTO public.user_draw_journal (user_id, game_id, title, main_numbers)
    VALUES (fixture_user_b, fixture_game, 'restore-drill-cross-user', ARRAY[1, 2, 3, 4, 5]);
    RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
  END;

  RESET ROLE;
  INSERT INTO public.user_roles (user_id, role) VALUES (fixture_user_a, 'admin');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.notifications (user_id, title) VALUES (fixture_user_b, 'restore-drill-admin-cross-user');
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_admin_notification_insert_denied'; END IF;
END;
$$;

ROLLBACK;
