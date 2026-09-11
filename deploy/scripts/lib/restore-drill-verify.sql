BEGIN;

SET LOCAL search_path = pg_catalog;

CREATE TEMP TABLE restore_drill_expectations (
  run_id text NOT NULL,
  jwt_sha256 text NOT NULL,
  jwt_expiry text NOT NULL,
  migration_count bigint NOT NULL,
  migration_latest_version text NOT NULL,
  migration_versions_sha256 text NOT NULL,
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
  :'expected_migration_versions_sha256',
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
  actual_versions_sha256 text;
  critical_table text;
  expected_policy record;
  raw_using text;
  raw_with_check text;
  normalized_using text;
  normalized_with_check text;
  effective_check text;
  effective_raw_check text;
  using_matches boolean;
  effective_check_matches boolean;
BEGIN
  SELECT * INTO expected FROM restore_drill_expectations;

  IF current_database() <> 'predikta_restore_drill' THEN RAISE EXCEPTION 'restore_drill_wrong_database'; END IF;
  IF current_setting('predikta.restore_drill_run_id', true) IS DISTINCT FROM expected.run_id THEN RAISE EXCEPTION 'restore_drill_wrong_run_marker'; END IF;
  IF current_setting('cron.database_name', true) IS DISTINCT FROM 'predikta_restore_drill' THEN RAISE EXCEPTION 'restore_drill_wrong_cron_database'; END IF;
  IF current_setting('cron.launch_active_jobs', true) IS DISTINCT FROM 'off' THEN RAISE EXCEPTION 'restore_drill_cron_jobs_enabled'; END IF;
  IF current_setting('predikta.restore_drill_jwt_sha256', true) IS NULL OR current_setting('predikta.restore_drill_jwt_sha256', true) !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'restore_drill_invalid_jwt_marker'; END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM pg_extension extension
      JOIN pg_namespace extension_schema ON extension_schema.oid = extension.extnamespace
     WHERE extension.extname = 'pgcrypto'
       AND extension_schema.nspname = 'extensions'
  ) THEN RAISE EXCEPTION 'restore_drill_pgcrypto_schema_invalid'; END IF;
  IF coalesce(encode(extensions.digest(current_setting('app.settings.jwt_secret', true), 'sha256'), 'hex'), '') IS DISTINCT FROM current_setting('predikta.restore_drill_jwt_sha256', true) THEN RAISE EXCEPTION 'restore_drill_jwt_secret_mismatch'; END IF;
  IF current_setting('predikta.restore_drill_jwt_sha256', true) IS DISTINCT FROM expected.jwt_sha256 THEN RAISE EXCEPTION 'restore_drill_jwt_hash_mismatch'; END IF;
  IF current_setting('app.settings.jwt_exp', true) IS DISTINCT FROM expected.jwt_expiry THEN RAISE EXCEPTION 'restore_drill_jwt_expiry_mismatch'; END IF;

  FOREACH required_schema IN ARRAY ARRAY['public', 'auth', 'storage', '_realtime', 'extensions', 'supabase_functions', 'vault', 'net', 'supabase_migrations'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = required_schema) THEN RAISE EXCEPTION 'restore_drill_schema_missing'; END IF;
  END LOOP;
  FOREACH required_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role', 'authenticator', 'supabase_admin', 'supabase_auth_admin', 'supabase_storage_admin', 'supabase_functions_admin', 'supabase_realtime_admin', 'pgbouncer'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = required_role) THEN RAISE EXCEPTION 'restore_drill_role_missing'; END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_realtime_admin' AND NOT rolsuper AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolcanlogin AND NOT rolreplication AND NOT rolbypassrls AND rolconnlimit = -1) THEN RAISE EXCEPTION 'restore_drill_realtime_role_invalid'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_auth_members membership JOIN pg_roles parent ON parent.oid = membership.roleid JOIN pg_roles member ON member.oid = membership.member WHERE parent.rolname = 'supabase_realtime_admin' AND member.rolname = 'postgres' AND NOT membership.admin_option) THEN RAISE EXCEPTION 'restore_drill_realtime_role_membership_invalid'; END IF;
  IF NOT pg_has_role('authenticator', 'anon', 'member') OR NOT pg_has_role('authenticator', 'authenticated', 'member') OR NOT pg_has_role('authenticator', 'service_role', 'member') THEN RAISE EXCEPTION 'restore_drill_authenticator_membership_missing'; END IF;
  FOREACH required_extension IN ARRAY ARRAY['pg_cron', 'pg_graphql', 'pg_net', 'pg_stat_statements', 'pgcrypto', 'pgjwt', 'plpgsql', 'supabase_vault', 'uuid-ossp'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = required_extension) THEN RAISE EXCEPTION 'restore_drill_extension_missing'; END IF;
  END LOOP;
  IF to_regprocedure('graphql_public.graphql(text,text,jsonb,jsonb)') IS NULL
     OR NOT EXISTS (
       SELECT 1
         FROM pg_proc procedure
         JOIN pg_roles owner ON owner.oid = procedure.proowner
         JOIN pg_depend dependency ON dependency.classid = 'pg_proc'::regclass
           AND dependency.objid = procedure.oid
           AND dependency.refclassid = 'pg_extension'::regclass
           AND dependency.refobjid = (SELECT oid FROM pg_extension WHERE extname = 'pg_graphql')
           AND dependency.deptype = 'e'
        WHERE procedure.oid = 'graphql_public.graphql(text,text,jsonb,jsonb)'::regprocedure
          AND procedure.prokind = 'f'
          AND procedure.prorettype = 'jsonb'::regtype
          AND procedure.proargnames = ARRAY['operationName', 'query', 'variables', 'extensions']
          AND procedure.prolang = (SELECT oid FROM pg_language WHERE lanname = 'sql')
          AND NOT procedure.prosecdef
          AND regexp_replace(pg_get_expr(procedure.proargdefaults, 0), '[[:space:]]+', '', 'g') = 'NULL::text,NULL::text,NULL::jsonb,NULL::jsonb'
          AND owner.rolname = 'supabase_admin'
          AND position('graphql.resolve' IN lower(procedure.prosrc)) > 0
     ) THEN
    RAISE EXCEPTION 'restore_drill_pg_graphql_wrapper_invalid';
  END IF;
  FOREACH required_role IN ARRAY ARRAY['postgres', 'anon', 'authenticated', 'service_role', 'supabase_admin'] LOOP
    IF NOT has_function_privilege(required_role, 'graphql_public.graphql(text,text,jsonb,jsonb)'::regprocedure, 'EXECUTE') THEN
      RAISE EXCEPTION 'restore_drill_pg_graphql_wrapper_execute_missing';
    END IF;
  END LOOP;
  IF to_regclass('public.profiles') IS NULL OR to_regclass('public.notifications') IS NULL OR to_regclass('public.user_draw_journal') IS NULL OR to_regclass('public.draw_games') IS NULL OR to_regclass('public.draw_results') IS NULL OR to_regclass('public.draw_result_tiers') IS NULL OR to_regclass('public.app_settings') IS NULL OR to_regclass('public.auth_providers') IS NULL OR to_regclass('public.smtp_settings') IS NULL OR to_regclass('public.webhooks') IS NULL OR to_regclass('public.setting_history') IS NULL OR to_regclass('public.audit_logs') IS NULL OR to_regclass('public.user_roles') IS NULL OR to_regclass('public.permissions') IS NULL OR to_regclass('public.role_permissions') IS NULL OR to_regclass('auth.users') IS NULL OR to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL OR to_regclass('supabase_migrations.schema_migrations') IS NULL THEN RAISE EXCEPTION 'restore_drill_table_missing'; END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'user_roles' AND t.tgname = 'trg_prevent_last_super_admin_loss' AND t.tgenabled IN ('O', 'A') AND t.tgfoid = 'public.prevent_last_super_admin_loss()'::regprocedure) THEN RAISE EXCEPTION 'restore_drill_super_admin_trigger_missing'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'auth_providers' AND t.tgname = 'trg_prevent_last_auth_provider_disabled' AND t.tgenabled IN ('O', 'A') AND t.tgfoid = 'public.prevent_last_auth_provider_disabled()'::regprocedure) THEN RAISE EXCEPTION 'restore_drill_auth_provider_trigger_missing'; END IF;
  IF position('pg_advisory_xact_lock(84224001)' IN pg_get_functiondef('public.prevent_last_super_admin_loss()'::regprocedure)) = 0 THEN RAISE EXCEPTION 'restore_drill_super_admin_guard_not_serialized'; END IF;
  IF position('pg_advisory_xact_lock(84224002)' IN pg_get_functiondef('public.prevent_last_auth_provider_disabled()'::regprocedure)) = 0 THEN RAISE EXCEPTION 'restore_drill_auth_provider_guard_not_serialized'; END IF;
  IF has_table_privilege('authenticated', 'public.audit_logs', 'INSERT') THEN RAISE EXCEPTION 'restore_drill_audit_insert_granted'; END IF;
  IF has_table_privilege('anon', 'public.audit_logs', 'INSERT') THEN RAISE EXCEPTION 'restore_drill_anon_audit_insert_granted'; END IF;
  FOREACH counted_table IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF NOT has_schema_privilege(counted_table, 'public', 'USAGE') THEN RAISE EXCEPTION 'restore_drill_public_usage_missing'; END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role' AND rolbypassrls) THEN RAISE EXCEPTION 'restore_drill_service_role_bypass_missing'; END IF;
  FOREACH counted_table IN ARRAY ARRAY['user_roles', 'permissions', 'role_permissions', 'app_settings', 'auth_providers', 'smtp_settings', 'webhooks', 'setting_history', 'audit_logs', 'profiles', 'notifications', 'user_draw_journal'] LOOP
    FOREACH required_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF NOT has_table_privilege('service_role', format('public.%I', counted_table), required_privilege) THEN RAISE EXCEPTION 'restore_drill_service_role_acl_missing'; END IF;
    END LOOP;
  END LOOP;
  FOREACH counted_table IN ARRAY ARRAY['profiles', 'notifications', 'user_draw_journal'] LOOP
    IF NOT has_table_privilege('authenticated', format('public.%I', counted_table), 'SELECT') THEN RAISE EXCEPTION 'restore_drill_authenticated_select_missing'; END IF;
  END LOOP;
  FOREACH counted_table IN ARRAY ARRAY['user_roles', 'permissions', 'role_permissions', 'app_settings', 'auth_providers', 'smtp_settings', 'webhooks', 'setting_history', 'audit_logs', 'profiles', 'notifications', 'user_draw_journal'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = counted_table AND c.relrowsecurity) THEN RAISE EXCEPTION 'restore_drill_rls_disabled'; END IF;
    IF EXISTS (SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = counted_table AND (0 = ANY(p.polroles) OR (SELECT oid FROM pg_roles WHERE rolname = 'anon') = ANY(p.polroles))) THEN RAISE EXCEPTION 'restore_drill_critical_policy_public_or_anon'; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'audit_logs' AND p.polcmd IN ('a', '*') AND (0 = ANY(p.polroles) OR (SELECT oid FROM pg_roles WHERE rolname = 'authenticated') = ANY(p.polroles))) THEN RAISE EXCEPTION 'restore_drill_audit_insert_policy_present'; END IF;

  FOR expected_policy IN
    SELECT * FROM (VALUES
      ('user_roles_read', 'user_roles', 'Users can view own roles', 'r', 'owner_or_admin'),
      ('permissions_read', 'permissions', 'Admins can read permissions', 'r', 'admin'),
      ('permissions_manage', 'permissions', 'Super admins can manage permissions', '*', 'super_admin'),
      ('role_permissions_read', 'role_permissions', 'Admins can read role_permissions', 'r', 'admin'),
      ('role_permissions_manage', 'role_permissions', 'Super admins can manage role_permissions', '*', 'super_admin'),
      ('app_settings_read', 'app_settings', 'Admins can read app settings', 'r', 'admin'),
      ('app_settings_manage', 'app_settings', 'Super admins can manage app settings', '*', 'super_admin'),
      ('app_settings_read_own_notification_preferences', 'app_settings', 'Users can read own notif prefs', 'r', 'own_notification_preference'),
      ('app_settings_insert_own_notification_preferences', 'app_settings', 'Users can insert own notif prefs', 'a', 'own_notification_preference'),
      ('app_settings_update_own_notification_preferences', 'app_settings', 'Users can update own notif prefs', 'w', 'own_notification_preference'),
      ('auth_providers_read', 'auth_providers', 'Super admins can read auth providers', 'r', 'super_admin'),
      ('auth_providers_manage', 'auth_providers', 'Super admins can manage auth providers', '*', 'super_admin'),
      ('smtp_settings_read', 'smtp_settings', 'Super admins can read smtp settings', 'r', 'super_admin'),
      ('smtp_settings_manage', 'smtp_settings', 'Super admins can manage smtp settings', '*', 'super_admin'),
      ('webhooks_read', 'webhooks', 'Admins can read webhooks', 'r', 'admin'),
      ('webhooks_manage', 'webhooks', 'Super admins can manage webhooks', '*', 'super_admin'),
      ('setting_history_read', 'setting_history', 'Admins can read setting history', 'r', 'admin'),
      ('setting_history_read', 'setting_history', 'Admins can read settings history', 'r', 'admin'),
      ('audit_logs_admin_read', 'audit_logs', 'Admins can read audit logs', 'r', 'admin'),
      ('audit_logs_owner_read', 'audit_logs', 'Users can read own audit logs', 'r', 'owner'),
      ('profiles_read', 'profiles', 'Users can view own profile', 'r', 'owner_or_admin'),
      ('profiles_update', 'profiles', 'Users can update own profile', 'w', 'owner_or_admin'),
      ('profiles_insert', 'profiles', 'System can insert profiles', 'a', 'owner'),
      ('notifications_read', 'notifications', 'Users can read own notifications', 'r', 'owner'),
      ('notifications_update', 'notifications', 'Users can update own notifications', 'w', 'owner'),
      ('notifications_insert', 'notifications', 'Admins or self can insert notifications', 'a', 'owner_or_admin'),
      ('user_draw_journal_manage', 'user_draw_journal', 'Users can CRUD own journal entries', '*', 'owner')
    ) AS contract(policy_id, table_name, policy_name, policy_command, predicate_kind)
  LOOP
    SELECT
      coalesce(pg_get_expr(p.polqual, p.polrelid), ''),
      coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''),
      regexp_replace(lower(coalesce(pg_get_expr(p.polqual, p.polrelid), '')), '[[:space:]]+', '', 'g'),
      regexp_replace(lower(coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')), '[[:space:]]+', '', 'g')
      INTO raw_using, raw_with_check, normalized_using, normalized_with_check
      FROM pg_policy p
      JOIN pg_class c ON c.oid = p.polrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = expected_policy.table_name
        AND p.polname = expected_policy.policy_name AND p.polcmd = expected_policy.policy_command
        AND p.polroles = ARRAY[(SELECT oid FROM pg_roles WHERE rolname = 'authenticated')];
    IF NOT FOUND THEN
      critical_table := CASE expected_policy.table_name
        WHEN 'user_roles' THEN 'user_roles'
        WHEN 'permissions' THEN 'permissions'
        WHEN 'role_permissions' THEN 'role_permissions'
        WHEN 'app_settings' THEN 'app_settings'
        WHEN 'auth_providers' THEN 'auth_providers'
        WHEN 'smtp_settings' THEN 'smtp_settings'
        WHEN 'webhooks' THEN 'webhooks'
        WHEN 'setting_history' THEN 'setting_history'
        WHEN 'audit_logs' THEN 'audit_logs'
        WHEN 'profiles' THEN 'profiles'
        WHEN 'notifications' THEN 'notifications'
        WHEN 'user_draw_journal' THEN 'user_draw_journal'
        ELSE 'unknown'
      END;
      IF EXISTS (
        SELECT 1 FROM pg_policy p
        JOIN pg_class c ON c.oid = p.polrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = expected_policy.table_name
          AND p.polname = expected_policy.policy_name
      ) THEN
        RAISE EXCEPTION 'restore_drill_critical_policy_contract_mismatch table=% kind=attribute', critical_table;
      END IF;
      RAISE EXCEPTION 'restore_drill_critical_policy_contract_mismatch table=% kind=missing', critical_table;
    END IF;
    IF expected_policy.policy_command = 'r' THEN
      IF normalized_using = '' OR normalized_with_check <> '' THEN RAISE EXCEPTION 'restore_drill_critical_policy_predicate_mismatch policy_id=%', expected_policy.policy_id; END IF;
      effective_check := normalized_using;
      effective_raw_check := raw_using;
    ELSIF expected_policy.policy_command = 'a' THEN
      IF normalized_using <> '' OR normalized_with_check = '' THEN RAISE EXCEPTION 'restore_drill_critical_policy_predicate_mismatch policy_id=%', expected_policy.policy_id; END IF;
      effective_check := normalized_with_check;
      effective_raw_check := raw_with_check;
    ELSE
      IF normalized_using = '' OR (expected_policy.predicate_kind = 'own_notification_preference' AND normalized_with_check = '') THEN RAISE EXCEPTION 'restore_drill_critical_policy_predicate_mismatch policy_id=%', expected_policy.policy_id; END IF;
      effective_check := CASE WHEN normalized_with_check = '' THEN normalized_using ELSE normalized_with_check END;
      effective_raw_check := CASE WHEN raw_with_check = '' THEN raw_using ELSE raw_with_check END;
    END IF;
    using_matches := (expected_policy.predicate_kind = 'owner' AND normalized_using IN ('auth.uid()=user_id', '(auth.uid()=user_id)', 'user_id=auth.uid()', '(user_id=auth.uid())'))
      OR (expected_policy.predicate_kind = 'owner_or_admin' AND normalized_using IN ('(auth.uid()=user_id)oris_admin(auth.uid())', '((auth.uid()=user_id)oris_admin(auth.uid()))', '((auth.uid()=user_id)orpublic.is_admin(auth.uid()))', '(user_id=auth.uid())oris_admin(auth.uid())', '((user_id=auth.uid())oris_admin(auth.uid()))', '(user_id=auth.uid())orpublic.is_admin(auth.uid())', '((user_id=auth.uid())orpublic.is_admin(auth.uid()))'))
      OR (expected_policy.predicate_kind = 'admin' AND normalized_using IN ('is_admin(auth.uid())', 'public.is_admin(auth.uid())'))
      OR (expected_policy.predicate_kind = 'super_admin' AND raw_using = 'public.has_role(auth.uid(), ''super_admin''::public.app_role)')
      OR (expected_policy.predicate_kind = 'own_notification_preference' AND raw_using = '(key = (''notif_prefs_''::text || (auth.uid())::text))');
    effective_check_matches := (expected_policy.predicate_kind = 'owner' AND effective_check IN ('auth.uid()=user_id', '(auth.uid()=user_id)', 'user_id=auth.uid()', '(user_id=auth.uid())'))
      OR (expected_policy.predicate_kind = 'owner_or_admin' AND effective_check IN ('(auth.uid()=user_id)oris_admin(auth.uid())', '((auth.uid()=user_id)oris_admin(auth.uid()))', '((auth.uid()=user_id)orpublic.is_admin(auth.uid()))', '(user_id=auth.uid())oris_admin(auth.uid())', '((user_id=auth.uid())oris_admin(auth.uid()))', '(user_id=auth.uid())orpublic.is_admin(auth.uid())', '((user_id=auth.uid())orpublic.is_admin(auth.uid()))'))
      OR (expected_policy.predicate_kind = 'admin' AND effective_check IN ('is_admin(auth.uid())', 'public.is_admin(auth.uid())'))
      OR (expected_policy.predicate_kind = 'super_admin' AND effective_raw_check = 'public.has_role(auth.uid(), ''super_admin''::public.app_role)')
      OR (expected_policy.predicate_kind = 'own_notification_preference' AND effective_raw_check = '(key = (''notif_prefs_''::text || (auth.uid())::text))');
    IF expected_policy.policy_command = 'r' AND NOT using_matches THEN
      RAISE EXCEPTION 'restore_drill_critical_policy_predicate_mismatch policy_id=%', expected_policy.policy_id;
    END IF;
    IF expected_policy.policy_command = 'a' AND NOT effective_check_matches THEN
      RAISE EXCEPTION 'restore_drill_critical_policy_predicate_mismatch policy_id=%', expected_policy.policy_id;
    END IF;
    IF expected_policy.policy_command IN ('w', '*') AND (NOT using_matches OR NOT effective_check_matches) THEN
      RAISE EXCEPTION 'restore_drill_critical_policy_predicate_mismatch policy_id=%', expected_policy.policy_id;
    END IF;
  END LOOP;
  SELECT CASE c.relname
      WHEN 'user_roles' THEN 'user_roles'
      WHEN 'permissions' THEN 'permissions'
      WHEN 'role_permissions' THEN 'role_permissions'
      WHEN 'app_settings' THEN 'app_settings'
      WHEN 'auth_providers' THEN 'auth_providers'
      WHEN 'smtp_settings' THEN 'smtp_settings'
      WHEN 'webhooks' THEN 'webhooks'
      WHEN 'setting_history' THEN 'setting_history'
      WHEN 'audit_logs' THEN 'audit_logs'
      WHEN 'profiles' THEN 'profiles'
      WHEN 'notifications' THEN 'notifications'
      WHEN 'user_draw_journal' THEN 'user_draw_journal'
      ELSE 'unknown'
    END INTO critical_table
    FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = ANY (ARRAY['user_roles', 'permissions', 'role_permissions', 'app_settings', 'auth_providers', 'smtp_settings', 'webhooks', 'setting_history', 'audit_logs', 'profiles', 'notifications', 'user_draw_journal'])
      AND NOT EXISTS (
        SELECT 1 FROM (VALUES
          ('user_roles', 'Users can view own roles', 'r'), ('permissions', 'Admins can read permissions', 'r'), ('permissions', 'Super admins can manage permissions', '*'), ('role_permissions', 'Admins can read role_permissions', 'r'), ('role_permissions', 'Super admins can manage role_permissions', '*'),
          ('app_settings', 'Admins can read app settings', 'r'), ('app_settings', 'Super admins can manage app settings', '*'), ('app_settings', 'Users can read own notif prefs', 'r'), ('app_settings', 'Users can insert own notif prefs', 'a'), ('app_settings', 'Users can update own notif prefs', 'w'), ('auth_providers', 'Super admins can read auth providers', 'r'), ('auth_providers', 'Super admins can manage auth providers', '*'),
          ('smtp_settings', 'Super admins can read smtp settings', 'r'), ('smtp_settings', 'Super admins can manage smtp settings', '*'), ('webhooks', 'Admins can read webhooks', 'r'),
          ('webhooks', 'Super admins can manage webhooks', '*'), ('setting_history', 'Admins can read setting history', 'r'), ('setting_history', 'Admins can read settings history', 'r'), ('audit_logs', 'Admins can read audit logs', 'r'), ('audit_logs', 'Users can read own audit logs', 'r'),
          ('profiles', 'Users can view own profile', 'r'), ('profiles', 'Users can update own profile', 'w'), ('profiles', 'System can insert profiles', 'a'),
          ('notifications', 'Users can read own notifications', 'r'), ('notifications', 'Users can update own notifications', 'w'), ('notifications', 'Admins or self can insert notifications', 'a'), ('user_draw_journal', 'Users can CRUD own journal entries', '*')
        ) AS contract(table_name, policy_name, policy_command)
        WHERE contract.table_name = c.relname AND contract.policy_name = p.polname AND contract.policy_command = p.polcmd
      )
    LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'restore_drill_critical_policy_contract_mismatch table=% kind=extra', critical_table; END IF;

  FOREACH excluded_table IN ARRAY ARRAY['app_releases', 'audit_logs', 'backup_catalog', 'connection_profiles_meta', 'migration_jobs', 'restore_jobs'] LOOP
    IF to_regclass(format('public.%I', excluded_table)) IS NULL THEN RAISE EXCEPTION 'restore_drill_excluded_table_missing'; END IF;
    EXECUTE format('SELECT count(*) FROM public.%I', excluded_table) INTO actual_count;
    IF actual_count <> 0 THEN RAISE EXCEPTION 'restore_drill_excluded_table_not_empty'; END IF;
  END LOOP;

  SELECT count(*), coalesce(max(version), ''), coalesce(encode(extensions.digest(string_agg(version, E'\n' ORDER BY version), 'sha256'), 'hex'), encode(extensions.digest('', 'sha256'), 'hex'))
    INTO actual_count, actual_latest_version, actual_versions_sha256 FROM supabase_migrations.schema_migrations;
  IF actual_count <> expected.migration_count OR actual_latest_version <> expected.migration_latest_version THEN RAISE EXCEPTION 'restore_drill_migration_history_mismatch'; END IF;
  IF actual_versions_sha256 <> expected.migration_versions_sha256 THEN RAISE EXCEPTION 'restore_drill_migration_versions_mismatch'; END IF;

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

\ir restore-drill-technical-acl-verify.sql

ROLLBACK;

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
  fixture_super_permission uuid;
  fixture_super_webhook uuid;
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

  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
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
  PERFORM set_config('request.jwt.claim.role', '', true);

  INSERT INTO public.app_settings (key, value) VALUES ('restore_drill_fixture', '{"fixture":true}');
  INSERT INTO public.smtp_settings (host) VALUES ('restore-drill.invalid');
  INSERT INTO public.webhooks (name, url) VALUES ('restore-drill-fixture', 'https://restore-drill.invalid/hook');
  INSERT INTO public.setting_history (setting_key, old_value, new_value, changed_by, source)
  VALUES ('restore_drill_fixture', NULL, '{"fixture":true}', fixture_user_b, 'restore_drill');
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id)
  VALUES
    (fixture_user_a, 'restore_drill.fixture', 'restore_drill', fixture_user_a::text),
    (fixture_user_b, 'restore_drill.fixture', 'restore_drill', fixture_user_b::text);
  INSERT INTO public.permissions (code, name) VALUES ('restore_drill.fixture', 'Restore drill fixture');
  INSERT INTO public.role_permissions (role, permission_id)
  SELECT 'admin', id FROM public.permissions WHERE code = 'restore_drill.fixture';

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', fixture_user_a::text, true);

  SELECT count(*) INTO visible_rows FROM public.profiles WHERE user_id = fixture_user_a;
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_profile_unavailable'; END IF;
  SELECT count(*) INTO visible_rows FROM public.profiles WHERE user_id = fixture_user_b;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  UPDATE public.profiles SET first_name = 'restore-drill-a' WHERE user_id = fixture_user_a;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_profile_mutation_denied'; END IF;
  BEGIN
    UPDATE public.profiles SET user_id = fixture_user_b WHERE user_id = fixture_user_a;
    RAISE EXCEPTION 'restore_drill_rls_owner_change_allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.profiles SET first_name = 'restore-drill-b' WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  DELETE FROM public.profiles WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  BEGIN
    INSERT INTO public.profiles (user_id) VALUES (fixture_user_b) ON CONFLICT (user_id) DO NOTHING;
    RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT count(*) INTO visible_rows FROM public.notifications WHERE user_id = fixture_user_a;
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_notification_unavailable'; END IF;
  SELECT count(*) INTO visible_rows FROM public.notifications WHERE user_id = fixture_user_b;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  UPDATE public.notifications SET is_read = true WHERE user_id = fixture_user_a;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_notification_mutation_denied'; END IF;
  BEGIN
    UPDATE public.notifications SET user_id = fixture_user_b WHERE user_id = fixture_user_a;
    RAISE EXCEPTION 'restore_drill_rls_owner_change_allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.notifications SET is_read = true WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  DELETE FROM public.notifications WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  BEGIN
    INSERT INTO public.notifications (user_id, title) VALUES (fixture_user_b, 'restore-drill-regular-cross-user');
    RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT count(*) INTO visible_rows FROM public.user_draw_journal WHERE user_id = fixture_user_a;
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_journal_unavailable'; END IF;
  SELECT count(*) INTO visible_rows FROM public.user_draw_journal WHERE user_id = fixture_user_b;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_allowed'; END IF;
  UPDATE public.user_draw_journal SET title = 'restore-drill-a-updated' WHERE user_id = fixture_user_a;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_journal_mutation_denied'; END IF;
  BEGIN
    UPDATE public.user_draw_journal SET user_id = fixture_user_b WHERE user_id = fixture_user_a;
    RAISE EXCEPTION 'restore_drill_rls_owner_change_allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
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
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT count(*) INTO visible_rows FROM public.user_roles WHERE user_id = fixture_user_a;
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_rls_own_role_unavailable'; END IF;
  SELECT count(*) INTO visible_rows FROM public.user_roles WHERE user_id = fixture_user_b;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_rls_cross_user_role_allowed'; END IF;
  SELECT count(*) INTO visible_rows FROM public.app_settings WHERE key = 'restore_drill_fixture';
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_settings_access_allowed'; END IF;
  SELECT count(*) INTO visible_rows FROM public.auth_providers WHERE id = fixture_provider_a;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_auth_provider_access_allowed'; END IF;
  SELECT count(*) INTO visible_rows FROM public.smtp_settings WHERE host = 'restore-drill.invalid';
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_smtp_access_allowed'; END IF;
  SELECT count(*) INTO visible_rows FROM public.webhooks WHERE name = 'restore-drill-fixture';
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_webhook_access_allowed'; END IF;
  SELECT count(*) INTO visible_rows FROM public.setting_history WHERE setting_key = 'restore_drill_fixture';
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_setting_history_access_allowed'; END IF;
  SELECT count(*) INTO visible_rows FROM public.audit_logs WHERE user_id = fixture_user_a;
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_regular_own_audit_unavailable'; END IF;
  SELECT count(*) INTO visible_rows FROM public.audit_logs WHERE user_id = fixture_user_b;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_cross_user_audit_allowed'; END IF;
  SELECT count(*) INTO visible_rows FROM public.permissions WHERE code = 'restore_drill.fixture';
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_permission_access_allowed'; END IF;
  UPDATE public.app_settings SET value = '{"fixture":false}' WHERE key = 'restore_drill_fixture';
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_settings_mutation_allowed'; END IF;
  UPDATE public.auth_providers SET is_enabled = false WHERE id = fixture_provider_a;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_auth_provider_mutation_allowed'; END IF;
  UPDATE public.smtp_settings SET is_active = true WHERE host = 'restore-drill.invalid';
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_smtp_mutation_allowed'; END IF;
  UPDATE public.webhooks SET is_active = false WHERE name = 'restore-drill-fixture';
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_webhook_mutation_allowed'; END IF;
  UPDATE public.permissions SET name = 'restore-drill-regular' WHERE code = 'restore_drill.fixture';
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_regular_permission_mutation_allowed'; END IF;

  RESET ROLE;
  INSERT INTO public.user_roles (user_id, role) VALUES (fixture_user_a, 'admin');
  SET LOCAL ROLE authenticated;
  INSERT INTO public.notifications (user_id, title) VALUES (fixture_user_b, 'restore-drill-admin-cross-user');
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_admin_notification_insert_denied'; END IF;
  SELECT count(*) INTO visible_rows FROM public.user_roles WHERE user_id = fixture_user_b;
  IF visible_rows <> 2 THEN RAISE EXCEPTION 'restore_drill_admin_role_read_denied'; END IF;
  SELECT count(*) INTO visible_rows FROM public.role_permissions WHERE role = 'admin' AND permission_id = (SELECT id FROM public.permissions WHERE code = 'restore_drill.fixture');
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_admin_role_permission_read_denied'; END IF;
  SELECT count(*) INTO visible_rows FROM public.permissions WHERE code = 'restore_drill.fixture';
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_admin_permission_read_denied'; END IF;
  SELECT count(*) INTO visible_rows FROM public.app_settings WHERE key = 'restore_drill_fixture';
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_admin_settings_read_denied'; END IF;
  SELECT count(*) INTO visible_rows FROM public.webhooks WHERE name = 'restore-drill-fixture';
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_admin_webhook_read_denied'; END IF;
  SELECT count(*) INTO visible_rows FROM public.setting_history WHERE setting_key = 'restore_drill_fixture';
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_admin_setting_history_read_denied'; END IF;
  SELECT count(*) INTO visible_rows FROM public.audit_logs WHERE user_id = fixture_user_b;
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_admin_audit_read_denied'; END IF;
  SELECT count(*) INTO visible_rows FROM public.auth_providers WHERE id = fixture_provider_a;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_admin_auth_provider_access_allowed'; END IF;
  SELECT count(*) INTO visible_rows FROM public.smtp_settings WHERE host = 'restore-drill.invalid';
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_admin_smtp_access_allowed'; END IF;
  UPDATE public.app_settings SET value = '{"fixture":false}' WHERE key = 'restore_drill_fixture';
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_admin_super_admin_setting_mutation_allowed'; END IF;
  UPDATE public.permissions SET name = 'restore-drill-admin' WHERE code = 'restore_drill.fixture';
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_admin_permission_mutation_allowed'; END IF;
  SELECT count(*) INTO visible_rows FROM public.user_draw_journal WHERE user_id = fixture_user_b;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_admin_journal_cross_user_allowed'; END IF;
  BEGIN
    INSERT INTO public.user_draw_journal (user_id, game_id, title, main_numbers)
    VALUES (fixture_user_b, fixture_game, 'restore-drill-admin-cross-user', ARRAY[1, 2, 3, 4, 5]);
    RAISE EXCEPTION 'restore_drill_admin_journal_cross_insert_allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.user_draw_journal SET title = 'restore-drill-admin-cross-update' WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_admin_journal_cross_update_allowed'; END IF;
  UPDATE public.user_draw_journal SET user_id = fixture_user_a WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_admin_journal_owner_change_allowed'; END IF;
  DELETE FROM public.user_draw_journal WHERE user_id = fixture_user_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_admin_journal_cross_delete_allowed'; END IF;

  RESET ROLE;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', fixture_user_b::text, true);
  SELECT count(*) INTO visible_rows FROM public.auth_providers WHERE id = fixture_provider_a;
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_super_admin_access_denied'; END IF;
  SELECT count(*) INTO visible_rows FROM public.smtp_settings WHERE host = 'restore-drill.invalid';
  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_super_admin_access_denied'; END IF;
  UPDATE public.app_settings SET value = '{"fixture":false}' WHERE key = 'restore_drill_fixture';
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_super_admin_access_denied'; END IF;
  INSERT INTO public.permissions (code, name) VALUES ('restore_drill.super', 'Restore drill super permission')
  RETURNING id INTO fixture_super_permission;
  UPDATE public.permissions SET name = 'Restore drill super permission updated' WHERE id = fixture_super_permission;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_super_admin_permission_mutation_denied'; END IF;
  INSERT INTO public.role_permissions (role, permission_id) VALUES ('user', fixture_super_permission);
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_super_admin_permission_mutation_denied'; END IF;
  DELETE FROM public.role_permissions WHERE role = 'user' AND permission_id = fixture_super_permission;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_super_admin_permission_mutation_denied'; END IF;
  DELETE FROM public.permissions WHERE id = fixture_super_permission;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_super_admin_permission_mutation_denied'; END IF;
  INSERT INTO public.webhooks (name, url) VALUES ('restore-drill-super-webhook', 'https://restore-drill.invalid/super')
  RETURNING id INTO fixture_super_webhook;
  UPDATE public.webhooks SET name = 'restore-drill-super-webhook-updated' WHERE id = fixture_super_webhook;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_super_admin_webhook_mutation_denied'; END IF;
  DELETE FROM public.webhooks WHERE id = fixture_super_webhook;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_super_admin_webhook_mutation_denied'; END IF;
  UPDATE public.auth_providers SET display_order = 1 WHERE id = fixture_provider_b;
  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_super_admin_auth_provider_mutation_denied'; END IF;

  RESET ROLE;
  SET LOCAL ROLE anon;
  BEGIN
    SELECT count(*) INTO visible_rows FROM public.profiles WHERE user_id = fixture_user_a;
    IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_anon_access_allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    SELECT count(*) INTO visible_rows FROM public.user_roles WHERE user_id = fixture_user_a;
    IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_anon_access_allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    SELECT count(*) INTO visible_rows FROM public.permissions WHERE code = 'restore_drill.fixture';
    IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_anon_access_allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    SELECT count(*) INTO visible_rows FROM public.app_settings WHERE key = 'restore_drill_fixture';
    IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_anon_access_allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    SELECT count(*) INTO visible_rows FROM public.auth_providers WHERE id = fixture_provider_a;
    IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_anon_access_allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    SELECT count(*) INTO visible_rows FROM public.smtp_settings WHERE host = 'restore-drill.invalid';
    IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_anon_access_allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    SELECT count(*) INTO visible_rows FROM public.webhooks WHERE name = 'restore-drill-fixture';
    IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_anon_access_allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    SELECT count(*) INTO visible_rows FROM public.setting_history WHERE setting_key = 'restore_drill_fixture';
    IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_anon_access_allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    SELECT count(*) INTO visible_rows FROM public.audit_logs WHERE user_id = fixture_user_a;
    IF visible_rows <> 0 THEN RAISE EXCEPTION 'restore_drill_anon_access_allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.app_settings SET value = '{"fixture":true}' WHERE key = 'restore_drill_fixture';
    GET DIAGNOSTICS rows_affected = ROW_COUNT;
    IF rows_affected <> 0 THEN RAISE EXCEPTION 'restore_drill_anon_mutation_allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RESET ROLE;
  SET LOCAL ROLE service_role;
  BEGIN
    SELECT count(*) INTO visible_rows FROM public.user_draw_journal WHERE user_id = fixture_user_b;
    IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_service_role_access_denied'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.app_settings SET value = '{"fixture":true}' WHERE key = 'restore_drill_fixture';
    GET DIAGNOSTICS rows_affected = ROW_COUNT;
    IF rows_affected <> 1 THEN RAISE EXCEPTION 'restore_drill_service_role_access_denied'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
END;
$$;

ROLLBACK;
