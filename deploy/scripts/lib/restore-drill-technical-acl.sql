BEGIN;

SET LOCAL search_path = pg_catalog;

SELECT set_config('predikta.restore_drill_expected_run_id', :'expected_run_id', true);
SELECT set_config('predikta.restore_drill_technical_acl_phase', 'pre_grant', true);
\ir restore-drill-technical-acl-verify.sql

DO $$
DECLARE
  expected record;
BEGIN
  IF current_database() <> 'predikta_restore_drill' THEN
    RAISE EXCEPTION 'restore_drill_technical_acl_wrong_database';
  END IF;
  IF current_setting('predikta.restore_drill_run_id', true)
       IS DISTINCT FROM current_setting('predikta.restore_drill_expected_run_id', true) THEN
    RAISE EXCEPTION 'restore_drill_technical_acl_wrong_run_marker';
  END IF;
  IF EXISTS (
    WITH RECURSIVE technical_ancestors(role_oid) AS (
      SELECT oid FROM pg_roles WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
      UNION
       SELECT membership.roleid
         FROM pg_auth_members membership
         JOIN technical_ancestors ancestor ON ancestor.role_oid = membership.member
        WHERE NOT (
          membership.member = (SELECT oid FROM pg_roles WHERE rolname = 'supabase_storage_admin')
          AND membership.roleid = (SELECT oid FROM pg_roles WHERE rolname = 'authenticator')
        )
    ), application_ancestors(role_oid) AS (
      SELECT oid FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
      UNION
      SELECT membership.roleid FROM pg_auth_members membership JOIN application_ancestors ancestor ON ancestor.role_oid = membership.member
    )
    SELECT 1
      FROM pg_roles role
     WHERE (role.rolname IN ('anon', 'authenticated', 'service_role') AND role.oid IN (SELECT role_oid FROM technical_ancestors))
        OR (role.rolname IN ('supabase_auth_admin', 'supabase_storage_admin') AND role.oid IN (SELECT role_oid FROM application_ancestors))
  ) THEN
    RAISE EXCEPTION 'restore_drill_technical_acl_application_membership_present';
  END IF;
  IF EXISTS (
     SELECT 1
       FROM pg_auth_members membership
       JOIN pg_roles technical_member ON technical_member.oid = membership.member
       JOIN pg_roles technical_parent ON technical_parent.oid = membership.roleid
      WHERE (
        technical_member.rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
        AND NOT (technical_member.rolname = 'supabase_storage_admin' AND technical_parent.rolname = 'authenticator')
      ) OR technical_parent.rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
   ) THEN
    RAISE EXCEPTION 'restore_drill_technical_acl_membership_present';
  END IF;

  FOR expected IN
    SELECT * FROM (VALUES
      ('auth', 'users', 'supabase_auth_admin'),
      ('storage', 'buckets', 'supabase_storage_admin'),
      ('storage', 'objects', 'supabase_storage_admin')
    ) AS contract(schema_name, table_name, role_name)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = expected.role_name)
       OR NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = expected.schema_name)
       OR to_regclass(format('%I.%I', expected.schema_name, expected.table_name)) IS NULL THEN
      RAISE EXCEPTION 'restore_drill_technical_acl_prerequisite_missing';
    END IF;
    IF NOT EXISTS (
      SELECT 1
        FROM pg_class relation
        JOIN pg_namespace schema ON schema.oid = relation.relnamespace
        JOIN pg_roles owner ON owner.oid = relation.relowner
       WHERE schema.nspname = expected.schema_name
         AND relation.relname = expected.table_name
         AND relation.relkind = 'r'
         AND owner.rolname = 'supabase_admin'
    ) THEN
      RAISE EXCEPTION 'restore_drill_technical_acl_owner_invalid';
    END IF;
    IF EXISTS (
      WITH RECURSIVE reachable_roles(role_oid) AS (
        SELECT oid FROM pg_roles WHERE rolname = expected.role_name
        UNION
        SELECT membership.roleid
          FROM pg_auth_members membership
          JOIN reachable_roles reachable ON reachable.role_oid = membership.member
      )
      SELECT 1
        FROM pg_namespace schema
        JOIN pg_roles target ON target.rolname = expected.role_name
        CROSS JOIN LATERAL aclexplode(coalesce(schema.nspacl, acldefault('n', schema.nspowner))) privilege
       WHERE schema.nspname = expected.schema_name
         AND (privilege.grantee = 0 OR privilege.grantee IN (SELECT role_oid FROM reachable_roles))
         AND NOT (privilege.grantee = target.oid AND privilege.privilege_type = 'USAGE' AND NOT privilege.is_grantable)
    ) THEN
      RAISE EXCEPTION 'restore_drill_technical_acl_preexisting_privilege';
    END IF;
    IF EXISTS (
      WITH RECURSIVE reachable_roles(role_oid) AS (
        SELECT oid FROM pg_roles WHERE rolname = expected.role_name
        UNION
        SELECT membership.roleid
          FROM pg_auth_members membership
          JOIN reachable_roles reachable ON reachable.role_oid = membership.member
      )
      SELECT 1
        FROM pg_class relation
        JOIN pg_namespace schema ON schema.oid = relation.relnamespace
        JOIN pg_roles target ON target.rolname = expected.role_name
        CROSS JOIN LATERAL aclexplode(coalesce(relation.relacl, acldefault('r', relation.relowner))) privilege
       WHERE schema.nspname = expected.schema_name
         AND relation.relname = expected.table_name
         AND (privilege.grantee = 0 OR privilege.grantee IN (SELECT role_oid FROM reachable_roles))
         AND NOT (privilege.grantee = target.oid AND privilege.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE') AND NOT privilege.is_grantable)
    ) THEN
      RAISE EXCEPTION 'restore_drill_technical_acl_preexisting_privilege';
    END IF;
    IF EXISTS (
      WITH RECURSIVE reachable_roles(role_oid) AS (
        SELECT oid FROM pg_roles WHERE rolname = expected.role_name
        UNION
        SELECT membership.roleid
          FROM pg_auth_members membership
          JOIN reachable_roles reachable ON reachable.role_oid = membership.member
      )
      SELECT 1
        FROM pg_attribute column_definition
        JOIN pg_class relation ON relation.oid = column_definition.attrelid
        JOIN pg_namespace schema ON schema.oid = relation.relnamespace
        CROSS JOIN LATERAL aclexplode(column_definition.attacl) privilege
       WHERE schema.nspname = expected.schema_name
         AND relation.relname = expected.table_name
         AND column_definition.attnum > 0
         AND NOT column_definition.attisdropped
         AND (privilege.grantee = 0 OR privilege.grantee IN (SELECT role_oid FROM reachable_roles))
    ) THEN
      RAISE EXCEPTION 'restore_drill_technical_acl_column_privilege';
    END IF;
  END LOOP;
END;
$$;

GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE auth.users TO supabase_auth_admin;
GRANT USAGE ON SCHEMA storage TO supabase_storage_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE storage.buckets, storage.objects TO supabase_storage_admin;

SELECT set_config('predikta.restore_drill_technical_acl_phase', 'post_grant', true);
\ir restore-drill-technical-acl-verify.sql

COMMIT;
