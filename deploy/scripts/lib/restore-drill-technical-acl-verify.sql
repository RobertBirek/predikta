SET LOCAL search_path = pg_catalog;

DO $$
DECLARE
  technical_acl record;
  technical_privilege text;
  counted_table text;
  required_privilege text;
  application_role record;
  application_role_ids oid[];
  login_role record;
  technical_role record;
  verification_phase text;
BEGIN
  verification_phase := coalesce(current_setting('predikta.restore_drill_technical_acl_phase', true), 'post_grant');
  IF verification_phase NOT IN ('pre_grant', 'post_grant') THEN RAISE EXCEPTION 'restore_drill_technical_acl_verification_phase_invalid'; END IF;

   FOR login_role IN
     SELECT oid, rolname, rolsuper
       FROM pg_roles login_candidate
      WHERE login_candidate.rolcanlogin
        AND login_candidate.rolname NOT IN ('postgres', 'authenticator', 'supabase_admin', 'supabase_auth_admin', 'supabase_storage_admin')
  LOOP
    IF login_role.rolsuper THEN RAISE EXCEPTION 'restore_drill_technical_acl_unexpected_login_access'; END IF;
    IF EXISTS (
      SELECT 1
        FROM pg_namespace schema
       WHERE schema.nspname IN ('auth', 'storage')
         AND schema.nspowner = login_role.oid
    ) OR EXISTS (
      SELECT 1
        FROM pg_class relation
        JOIN pg_namespace schema ON schema.oid = relation.relnamespace
       WHERE (schema.nspname, relation.relname) IN (('auth', 'users'), ('storage', 'buckets'), ('storage', 'objects'))
         AND relation.relowner = login_role.oid
    ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_unexpected_login_access'; END IF;
    IF EXISTS (
      SELECT 1
        FROM pg_namespace schema
       WHERE schema.nspname IN ('auth', 'storage')
         AND (
           has_schema_privilege(login_role.oid, schema.oid, 'USAGE')
           OR has_schema_privilege(login_role.oid, schema.oid, 'CREATE')
         )
    ) OR EXISTS (
      SELECT 1
        FROM pg_class relation
        JOIN pg_namespace schema ON schema.oid = relation.relnamespace
       WHERE (schema.nspname, relation.relname) IN (('auth', 'users'), ('storage', 'buckets'), ('storage', 'objects'))
         AND relation.relkind = 'r'
         AND (
           has_table_privilege(login_role.oid, relation.oid, 'SELECT')
           OR has_table_privilege(login_role.oid, relation.oid, 'INSERT')
           OR has_table_privilege(login_role.oid, relation.oid, 'UPDATE')
           OR has_table_privilege(login_role.oid, relation.oid, 'DELETE')
           OR has_table_privilege(login_role.oid, relation.oid, 'TRUNCATE')
           OR has_table_privilege(login_role.oid, relation.oid, 'REFERENCES')
           OR has_table_privilege(login_role.oid, relation.oid, 'TRIGGER')
           OR has_any_column_privilege(login_role.oid, relation.oid, 'SELECT')
           OR has_any_column_privilege(login_role.oid, relation.oid, 'INSERT')
           OR has_any_column_privilege(login_role.oid, relation.oid, 'UPDATE')
           OR has_any_column_privilege(login_role.oid, relation.oid, 'REFERENCES')
         )
    ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_unexpected_login_access'; END IF;
    IF EXISTS (
       WITH RECURSIVE membership_edges(parent_role_oid, member_role_oid) AS (
         SELECT membership.roleid, membership.member FROM pg_auth_members membership
         UNION ALL
         SELECT membership.member, membership.roleid FROM pg_auth_members membership
       ), connected_memberships(role_oid) AS (
         SELECT login_role.oid
         UNION
         SELECT membership_edge.member_role_oid
           FROM membership_edges membership_edge
           JOIN connected_memberships reachable_role ON membership_edge.parent_role_oid = reachable_role.role_oid
       )
      SELECT 1
        FROM pg_roles connected_role
       WHERE connected_role.oid IN (SELECT role_oid FROM connected_memberships)
         AND connected_role.oid <> login_role.oid
         AND (
           connected_role.rolsuper
           OR EXISTS (
             SELECT 1
               FROM pg_namespace schema
              WHERE schema.nspname IN ('auth', 'storage')
                AND (
                  schema.nspowner = connected_role.oid
                  OR has_schema_privilege(connected_role.oid, schema.oid, 'USAGE')
                  OR has_schema_privilege(connected_role.oid, schema.oid, 'CREATE')
                )
           )
           OR EXISTS (
             SELECT 1
               FROM pg_class relation
               JOIN pg_namespace schema ON schema.oid = relation.relnamespace
              WHERE (schema.nspname, relation.relname) IN (('auth', 'users'), ('storage', 'buckets'), ('storage', 'objects'))
                AND relation.relkind = 'r'
                AND (
                  relation.relowner = connected_role.oid
                  OR has_table_privilege(connected_role.oid, relation.oid, 'SELECT')
                  OR has_table_privilege(connected_role.oid, relation.oid, 'INSERT')
                  OR has_table_privilege(connected_role.oid, relation.oid, 'UPDATE')
                  OR has_table_privilege(connected_role.oid, relation.oid, 'DELETE')
                  OR has_table_privilege(connected_role.oid, relation.oid, 'TRUNCATE')
                  OR has_table_privilege(connected_role.oid, relation.oid, 'REFERENCES')
                  OR has_table_privilege(connected_role.oid, relation.oid, 'TRIGGER')
                  OR has_any_column_privilege(connected_role.oid, relation.oid, 'SELECT')
                  OR has_any_column_privilege(connected_role.oid, relation.oid, 'INSERT')
                  OR has_any_column_privilege(connected_role.oid, relation.oid, 'UPDATE')
                  OR has_any_column_privilege(connected_role.oid, relation.oid, 'REFERENCES')
                )
           )
         )
    ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_unexpected_login_access'; END IF;
  END LOOP;

  IF EXISTS (
    WITH RECURSIVE technical_ancestors(role_oid) AS (
      SELECT oid FROM pg_roles WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
      UNION
       SELECT membership.roleid
         FROM pg_auth_members membership
         JOIN technical_ancestors ancestor ON ancestor.role_oid = membership.member
    ), application_ancestors(role_oid) AS (
      SELECT oid FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
      UNION
       SELECT membership.roleid
         FROM pg_auth_members membership
         JOIN application_ancestors ancestor ON ancestor.role_oid = membership.member
    )
    SELECT 1
      FROM pg_roles role
     WHERE (role.rolname IN ('anon', 'authenticated', 'service_role') AND role.oid IN (SELECT role_oid FROM technical_ancestors))
        OR (role.rolname IN ('supabase_auth_admin', 'supabase_storage_admin') AND role.oid IN (SELECT role_oid FROM application_ancestors))
  ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_application_membership_present'; END IF;

  IF EXISTS (
     SELECT 1
       FROM pg_auth_members membership
       JOIN pg_roles technical_member ON technical_member.oid = membership.member
       JOIN pg_roles technical_parent ON technical_parent.oid = membership.roleid
       WHERE (
         technical_member.rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
       ) OR technical_parent.rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
  ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_membership_present'; END IF;

  IF EXISTS (
    SELECT 1 FROM pg_roles
     WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
       AND rolinherit
  ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_technical_role_inherit_invalid'; END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_roles
     WHERE rolname = 'supabase_storage_admin'
       AND NOT rolsuper
       AND NOT rolinherit
       AND NOT rolcreaterole
       AND NOT rolcreatedb
       AND NOT rolcanlogin
       AND NOT rolreplication
       AND NOT rolbypassrls
       AND rolconnlimit = -1
  ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_storage_role_invalid'; END IF;

  IF (SELECT count(*) FROM pg_auth_members membership JOIN pg_roles parent ON parent.oid = membership.roleid JOIN pg_roles member ON member.oid = membership.member WHERE parent.rolname IN ('anon', 'authenticated', 'service_role') AND member.rolname = 'authenticator') <> 3
  THEN RAISE EXCEPTION 'restore_drill_technical_acl_membership_expected_missing'; END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_auth_members membership
      JOIN pg_roles parent ON parent.oid = membership.roleid
      JOIN pg_roles member ON member.oid = membership.member
     WHERE membership.admin_option
       AND (
         parent.rolname IN ('supabase_auth_admin', 'supabase_storage_admin', 'authenticator', 'anon', 'authenticated', 'service_role')
         OR member.rolname IN ('supabase_auth_admin', 'supabase_storage_admin', 'authenticator', 'anon', 'authenticated', 'service_role')
       )
  ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_membership_admin_option_present'; END IF;

  -- NOINHERIT does not remove membership. Follow grants toward parent
  -- roles only, including roles reachable by the authenticator.
  WITH RECURSIVE application_parents(role_oid) AS (
    SELECT oid FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role', 'authenticator')
    UNION
    SELECT membership.roleid FROM pg_auth_members membership
      JOIN application_parents child ON child.role_oid = membership.member
  )
  SELECT array_agg(role_oid) INTO application_role_ids FROM application_parents;
  IF EXISTS (
    SELECT 1 FROM pg_roles
     WHERE oid = ANY(application_role_ids)
       AND rolname IN ('pg_read_all_data', 'pg_write_all_data')
  ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_membership_predefined_privilege_present'; END IF;

  IF EXISTS (
    WITH RECURSIVE technical_ancestry(role_oid) AS (
      SELECT oid FROM pg_roles WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
      UNION
      SELECT membership.roleid
        FROM pg_auth_members membership
        JOIN technical_ancestry reachable ON reachable.role_oid = membership.member
    )
    SELECT 1
      FROM pg_roles reachable
     WHERE reachable.oid IN (SELECT role_oid FROM technical_ancestry)
       AND reachable.rolname LIKE E'pg\\_%' ESCAPE E'\\'
  ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_membership_predefined_privilege_present'; END IF;

  IF EXISTS (
    WITH RECURSIVE technical_ancestry(role_oid) AS (
      SELECT oid FROM pg_roles WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
      UNION
      SELECT membership.roleid
        FROM pg_auth_members membership
        JOIN technical_ancestry reachable ON reachable.role_oid = membership.member
    )
    SELECT 1
      FROM pg_roles reachable
     WHERE reachable.oid IN (SELECT role_oid FROM technical_ancestry)
       AND reachable.rolname NOT IN ('supabase_auth_admin', 'supabase_storage_admin')
  ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_membership_present'; END IF;

  IF EXISTS (
    WITH RECURSIVE technical_ancestry(role_oid) AS (
      SELECT oid FROM pg_roles WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
      UNION
      SELECT membership.roleid
        FROM pg_auth_members membership
        JOIN technical_ancestry reachable ON reachable.role_oid = membership.member
    )
    SELECT 1
      FROM pg_roles ancestor
     WHERE ancestor.oid IN (SELECT role_oid FROM technical_ancestry)
       AND ancestor.rolname NOT IN ('supabase_auth_admin', 'supabase_storage_admin')
       AND (
         ancestor.rolsuper
         OR EXISTS (
           SELECT 1
             FROM pg_namespace protected_schema
            WHERE protected_schema.nspname IN ('auth', 'storage')
              AND (
                protected_schema.nspowner = ancestor.oid
                OR has_schema_privilege(ancestor.oid, protected_schema.oid, 'USAGE')
                OR has_schema_privilege(ancestor.oid, protected_schema.oid, 'CREATE')
              )
         )
         OR EXISTS (
           SELECT 1
             FROM pg_class protected_relation
             JOIN pg_namespace protected_schema ON protected_schema.oid = protected_relation.relnamespace
            WHERE (protected_schema.nspname, protected_relation.relname) IN (('auth', 'users'), ('storage', 'buckets'), ('storage', 'objects'))
              AND protected_relation.relkind = 'r'
              AND (
                protected_relation.relowner = ancestor.oid
                OR has_table_privilege(ancestor.oid, protected_relation.oid, 'SELECT')
                OR has_table_privilege(ancestor.oid, protected_relation.oid, 'INSERT')
                OR has_table_privilege(ancestor.oid, protected_relation.oid, 'UPDATE')
                OR has_table_privilege(ancestor.oid, protected_relation.oid, 'DELETE')
                OR has_table_privilege(ancestor.oid, protected_relation.oid, 'TRUNCATE')
                OR has_table_privilege(ancestor.oid, protected_relation.oid, 'REFERENCES')
                OR has_table_privilege(ancestor.oid, protected_relation.oid, 'TRIGGER')
                OR has_any_column_privilege(ancestor.oid, protected_relation.oid, 'SELECT')
                OR has_any_column_privilege(ancestor.oid, protected_relation.oid, 'INSERT')
                OR has_any_column_privilege(ancestor.oid, protected_relation.oid, 'UPDATE')
                OR has_any_column_privilege(ancestor.oid, protected_relation.oid, 'REFERENCES')
              )
         )
       )
  ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_technical_ancestry_privilege_present'; END IF;

   FOR technical_role IN
     SELECT oid, rolname, rolsuper FROM pg_roles WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
   LOOP
     IF technical_role.rolsuper THEN RAISE EXCEPTION 'restore_drill_technical_acl_unexpected_privilege'; END IF;
     IF EXISTS (
       SELECT 1
         FROM pg_namespace protected_schema
        WHERE protected_schema.nspname IN ('auth', 'storage')
          AND protected_schema.nspowner = technical_role.oid
     ) OR EXISTS (
       SELECT 1
         FROM pg_class protected_relation
         JOIN pg_namespace protected_schema ON protected_schema.oid = protected_relation.relnamespace
        WHERE (protected_schema.nspname, protected_relation.relname) IN (('auth', 'users'), ('storage', 'buckets'), ('storage', 'objects'))
          AND protected_relation.relowner = technical_role.oid
     ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_owner_invalid'; END IF;
     IF EXISTS (
       SELECT 1
         FROM pg_namespace protected_schema
         CROSS JOIN LATERAL aclexplode(coalesce(protected_schema.nspacl, acldefault('n', protected_schema.nspowner))) privilege
        WHERE protected_schema.nspname IN ('auth', 'storage')
          AND privilege.grantee = technical_role.oid
          AND NOT (
            (technical_role.rolname = 'supabase_auth_admin' AND protected_schema.nspname = 'auth')
            OR (technical_role.rolname = 'supabase_storage_admin' AND protected_schema.nspname = 'storage')
          )
     ) OR EXISTS (
       SELECT 1
         FROM pg_class protected_relation
         JOIN pg_namespace protected_schema ON protected_schema.oid = protected_relation.relnamespace
         CROSS JOIN LATERAL aclexplode(coalesce(protected_relation.relacl, acldefault('r', protected_relation.relowner))) privilege
        WHERE (protected_schema.nspname, protected_relation.relname) IN (('auth', 'users'), ('storage', 'buckets'), ('storage', 'objects'))
          AND privilege.grantee = technical_role.oid
          AND NOT (
            (technical_role.rolname = 'supabase_auth_admin' AND protected_schema.nspname = 'auth' AND protected_relation.relname = 'users')
            OR (technical_role.rolname = 'supabase_storage_admin' AND protected_schema.nspname = 'storage' AND protected_relation.relname IN ('buckets', 'objects'))
          )
     ) THEN
       IF verification_phase = 'pre_grant' THEN
         RAISE EXCEPTION 'restore_drill_technical_acl_preexisting_privilege';
       END IF;
       RAISE EXCEPTION 'restore_drill_technical_acl_unexpected_privilege';
     END IF;
   END LOOP;

  IF verification_phase = 'post_grant' THEN
    IF NOT has_schema_privilege('supabase_auth_admin', 'auth', 'USAGE') THEN RAISE EXCEPTION 'restore_drill_technical_acl_usage_missing'; END IF;
    IF NOT has_schema_privilege('supabase_storage_admin', 'storage', 'USAGE') THEN RAISE EXCEPTION 'restore_drill_technical_acl_usage_missing'; END IF;
    FOREACH required_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF NOT has_table_privilege('supabase_auth_admin', 'auth.users', required_privilege) THEN RAISE EXCEPTION 'restore_drill_auth_admin_acl_missing'; END IF;
    END LOOP;
    FOREACH counted_table IN ARRAY ARRAY['buckets', 'objects'] LOOP
      FOREACH required_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
        IF NOT has_table_privilege('supabase_storage_admin', format('storage.%I', counted_table), required_privilege) THEN RAISE EXCEPTION 'restore_drill_storage_admin_acl_missing'; END IF;
      END LOOP;
    END LOOP;
  END IF;

  FOR technical_acl IN
    SELECT * FROM (VALUES
      ('auth', 'users', 'supabase_auth_admin'),
      ('storage', 'buckets', 'supabase_storage_admin'),
      ('storage', 'objects', 'supabase_storage_admin')
    ) AS contract(schema_name, table_name, role_name)
  LOOP
    IF verification_phase = 'post_grant' AND NOT EXISTS (
      SELECT 1
        FROM pg_class relation
        JOIN pg_namespace schema ON schema.oid = relation.relnamespace
        JOIN pg_roles owner ON owner.oid = relation.relowner
       WHERE schema.nspname = technical_acl.schema_name
         AND relation.relname = technical_acl.table_name
         AND relation.relkind = 'r'
         AND owner.rolname = 'supabase_admin'
    ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_owner_invalid'; END IF;
    FOR application_role IN
       SELECT oid, rolname, rolsuper FROM pg_roles WHERE oid = ANY(application_role_ids)
    LOOP
      IF application_role.rolsuper THEN RAISE EXCEPTION 'restore_drill_technical_acl_application_effective_privilege_present'; END IF;
      IF EXISTS (
        SELECT 1
          FROM pg_class relation
          JOIN pg_namespace schema ON schema.oid = relation.relnamespace
         WHERE schema.nspname = technical_acl.schema_name
           AND relation.relname = technical_acl.table_name
           AND relation.relkind = 'r'
           AND (schema.nspowner = application_role.oid OR relation.relowner = application_role.oid)
      ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_application_effective_privilege_present'; END IF;
      IF EXISTS (
        SELECT 1
          FROM pg_namespace schema
         WHERE schema.nspname = technical_acl.schema_name
           AND (
             has_schema_privilege(application_role.oid, schema.oid, 'USAGE')
             OR has_schema_privilege(application_role.oid, schema.oid, 'CREATE')
           )
      ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_application_effective_privilege_present'; END IF;
      IF EXISTS (
        SELECT 1
          FROM pg_class relation
          JOIN pg_namespace schema ON schema.oid = relation.relnamespace
         WHERE schema.nspname = technical_acl.schema_name
           AND relation.relname = technical_acl.table_name
           AND relation.relkind = 'r'
           AND (
             has_table_privilege(application_role.oid, relation.oid, 'SELECT')
             OR has_table_privilege(application_role.oid, relation.oid, 'INSERT')
             OR has_table_privilege(application_role.oid, relation.oid, 'UPDATE')
             OR has_table_privilege(application_role.oid, relation.oid, 'DELETE')
             OR has_table_privilege(application_role.oid, relation.oid, 'TRUNCATE')
             OR has_table_privilege(application_role.oid, relation.oid, 'REFERENCES')
             OR has_table_privilege(application_role.oid, relation.oid, 'TRIGGER')
           )
      ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_application_effective_privilege_present'; END IF;
      IF EXISTS (
        SELECT 1
          FROM pg_class relation
          JOIN pg_namespace schema ON schema.oid = relation.relnamespace
         WHERE schema.nspname = technical_acl.schema_name
           AND relation.relname = technical_acl.table_name
           AND relation.relkind = 'r'
           AND (
             has_any_column_privilege(application_role.oid, relation.oid, 'SELECT')
             OR has_any_column_privilege(application_role.oid, relation.oid, 'INSERT')
             OR has_any_column_privilege(application_role.oid, relation.oid, 'UPDATE')
             OR has_any_column_privilege(application_role.oid, relation.oid, 'REFERENCES')
           )
      ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_application_effective_privilege_present'; END IF;
    END LOOP;
    IF verification_phase = 'post_grant' AND NOT EXISTS (
      SELECT 1
        FROM pg_namespace schema
        JOIN pg_roles target ON target.rolname = technical_acl.role_name
        CROSS JOIN LATERAL aclexplode(coalesce(schema.nspacl, acldefault('n', schema.nspowner))) privilege
       WHERE schema.nspname = technical_acl.schema_name
         AND privilege.grantee = target.oid
         AND privilege.privilege_type = 'USAGE'
         AND NOT privilege.is_grantable
    ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_usage_missing'; END IF;
    IF verification_phase = 'post_grant' AND EXISTS (
      WITH RECURSIVE reachable_roles(role_oid) AS (
        SELECT oid FROM pg_roles WHERE rolname = technical_acl.role_name
        UNION
        SELECT membership.roleid FROM pg_auth_members membership JOIN reachable_roles reachable ON reachable.role_oid = membership.member
      )
      SELECT 1
        FROM pg_namespace schema
        JOIN pg_roles target ON target.rolname = technical_acl.role_name
        CROSS JOIN LATERAL aclexplode(coalesce(schema.nspacl, acldefault('n', schema.nspowner))) privilege
       WHERE schema.nspname = technical_acl.schema_name
         AND (privilege.grantee = 0 OR privilege.grantee IN (SELECT role_oid FROM reachable_roles))
         AND NOT (privilege.grantee = target.oid AND privilege.privilege_type = 'USAGE' AND NOT privilege.is_grantable)
    ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_unexpected_privilege'; END IF;
    FOREACH technical_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF verification_phase = 'post_grant' AND NOT EXISTS (
        SELECT 1
          FROM pg_class relation
          JOIN pg_namespace schema ON schema.oid = relation.relnamespace
          JOIN pg_roles target ON target.rolname = technical_acl.role_name
          CROSS JOIN LATERAL aclexplode(coalesce(relation.relacl, acldefault('r', relation.relowner))) privilege
         WHERE schema.nspname = technical_acl.schema_name
           AND relation.relname = technical_acl.table_name
           AND privilege.grantee = target.oid
           AND privilege.privilege_type = technical_privilege
           AND NOT privilege.is_grantable
      ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_dml_missing'; END IF;
    END LOOP;
    IF verification_phase = 'post_grant' AND EXISTS (
      WITH RECURSIVE reachable_roles(role_oid) AS (
        SELECT oid FROM pg_roles WHERE rolname = technical_acl.role_name
        UNION
        SELECT membership.roleid FROM pg_auth_members membership JOIN reachable_roles reachable ON reachable.role_oid = membership.member
      )
      SELECT 1
        FROM pg_class relation
        JOIN pg_namespace schema ON schema.oid = relation.relnamespace
        JOIN pg_roles target ON target.rolname = technical_acl.role_name
        CROSS JOIN LATERAL aclexplode(coalesce(relation.relacl, acldefault('r', relation.relowner))) privilege
       WHERE schema.nspname = technical_acl.schema_name
         AND relation.relname = technical_acl.table_name
         AND (privilege.grantee = 0 OR privilege.grantee IN (SELECT role_oid FROM reachable_roles))
         AND NOT (privilege.grantee = target.oid AND privilege.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE') AND NOT privilege.is_grantable)
    ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_unexpected_privilege'; END IF;
    IF verification_phase = 'post_grant' AND EXISTS (
      WITH RECURSIVE reachable_roles(role_oid) AS (
        SELECT oid FROM pg_roles WHERE rolname = technical_acl.role_name
        UNION
        SELECT membership.roleid FROM pg_auth_members membership JOIN reachable_roles reachable ON reachable.role_oid = membership.member
      )
      SELECT 1
        FROM pg_attribute column_definition
        JOIN pg_class relation ON relation.oid = column_definition.attrelid
        JOIN pg_namespace schema ON schema.oid = relation.relnamespace
        CROSS JOIN LATERAL aclexplode(column_definition.attacl) privilege
       WHERE schema.nspname = technical_acl.schema_name
         AND relation.relname = technical_acl.table_name
         AND column_definition.attnum > 0
         AND NOT column_definition.attisdropped
         AND (privilege.grantee = 0 OR privilege.grantee IN (SELECT role_oid FROM reachable_roles))
    ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_column_privilege'; END IF;
  END LOOP;
END;
$$;
