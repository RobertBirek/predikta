BEGIN;

SET LOCAL search_path = pg_catalog;

DO $$
DECLARE
  graphql_extension_oid oid;
  graphql_wrapper_oid oid;
  expected_body text := 'selectgraphql.resolve(query:=query,variables:=coalesce(variables,''{}''),"operationName":="operationName",extensions:=extensions);';
BEGIN
  IF current_database() <> 'predikta_restore_drill' THEN
    RAISE EXCEPTION 'restore_drill_wrong_database';
  END IF;

  SELECT extension.oid
    INTO graphql_extension_oid
    FROM pg_extension extension
    JOIN pg_namespace extension_schema ON extension_schema.oid = extension.extnamespace
   WHERE extension.extname = 'pg_graphql'
     AND extension_schema.nspname = 'graphql';
  IF graphql_extension_oid IS NULL THEN
    RAISE EXCEPTION 'restore_drill_pg_graphql_extension_missing';
  END IF;

  IF to_regprocedure('graphql.resolve(text,jsonb,text,jsonb)') IS NULL
     OR NOT EXISTS (
       SELECT 1
         FROM pg_depend dependency
        WHERE dependency.classid = 'pg_proc'::regclass
          AND dependency.objid = 'graphql.resolve(text,jsonb,text,jsonb)'::regprocedure
          AND dependency.refclassid = 'pg_extension'::regclass
          AND dependency.refobjid = graphql_extension_oid
          AND dependency.deptype = 'e'
     ) THEN
    RAISE EXCEPTION 'restore_drill_pg_graphql_resolve_missing';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'graphql_public') THEN
    RAISE EXCEPTION 'restore_drill_graphql_public_schema_missing';
  END IF;

  graphql_wrapper_oid := to_regprocedure('graphql_public.graphql(text,text,jsonb,jsonb)');
  IF graphql_wrapper_oid IS NULL THEN
    CREATE OR REPLACE FUNCTION graphql_public.graphql(
      "operationName" text DEFAULT NULL::text,
      query text DEFAULT NULL::text,
      variables jsonb DEFAULT NULL::jsonb,
      extensions jsonb DEFAULT NULL::jsonb
    ) RETURNS jsonb
    LANGUAGE sql
    SECURITY INVOKER
    AS $graphql_wrapper$
      select graphql.resolve(
        query := query,
        variables := coalesce(variables, '{}'),
        "operationName" := "operationName",
        extensions := extensions
      );
    $graphql_wrapper$;
    graphql_wrapper_oid := 'graphql_public.graphql(text,text,jsonb,jsonb)'::regprocedure;
  ELSE
    IF NOT EXISTS (
      SELECT 1
        FROM pg_proc procedure
       WHERE procedure.oid = graphql_wrapper_oid
         AND procedure.prokind = 'f'
         AND procedure.prorettype = 'jsonb'::regtype
         AND procedure.proargnames = ARRAY['operationName', 'query', 'variables', 'extensions']
         AND procedure.prolang = 'sql'::regproc
         AND NOT procedure.prosecdef
         AND regexp_replace(pg_get_expr(procedure.proargdefaults, 0), '[[:space:]]+', '', 'g') = 'NULL::text,NULL::text,NULL::jsonb,NULL::jsonb'
         AND regexp_replace(procedure.prosrc, '[[:space:]]+', '', 'g') = expected_body
    ) THEN
      RAISE EXCEPTION 'restore_drill_pg_graphql_wrapper_incompatible';
    END IF;
  END IF;

  ALTER FUNCTION graphql_public.graphql(text,text,jsonb,jsonb) OWNER TO supabase_admin;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_depend dependency
     WHERE dependency.classid = 'pg_proc'::regclass
       AND dependency.objid = graphql_wrapper_oid
       AND dependency.refclassid = 'pg_extension'::regclass
       AND dependency.refobjid = graphql_extension_oid
       AND dependency.deptype = 'e'
  ) THEN
    ALTER EXTENSION pg_graphql ADD FUNCTION graphql_public.graphql(text,text,jsonb,jsonb);
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_proc procedure
      JOIN pg_roles owner ON owner.oid = procedure.proowner
      JOIN pg_depend dependency ON dependency.classid = 'pg_proc'::regclass
        AND dependency.objid = procedure.oid
        AND dependency.refclassid = 'pg_extension'::regclass
        AND dependency.refobjid = graphql_extension_oid
        AND dependency.deptype = 'e'
     WHERE procedure.oid = graphql_wrapper_oid
       AND owner.rolname = 'supabase_admin'
  ) THEN
    RAISE EXCEPTION 'restore_drill_pg_graphql_wrapper_membership_invalid';
  END IF;
END;
$$;

COMMIT;
