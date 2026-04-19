-- C-03: Harden audit_logs by removing direct INSERT from authenticated role
-- and providing a controlled SECURITY DEFINER function for app-level logging.

-- 1) Drop the permissive INSERT policy that allowed any authenticated user
--    to insert rows directly into audit_logs.
DROP POLICY IF EXISTS "Authenticated users can insert audit logs" ON public.audit_logs;

-- 2) Create a controlled logging function. Triggers (which are SECURITY DEFINER)
--    keep working because they bypass RLS; this function provides the only
--    sanctioned path for the application layer.
CREATE OR REPLACE FUNCTION public.log_audit_event(
  _action text,
  _entity_type text DEFAULT NULL,
  _entity_id text DEFAULT NULL,
  _details jsonb DEFAULT '{}'::jsonb,
  _ip_address text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _new_id uuid;
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'log_audit_event requires an authenticated user';
  END IF;

  IF _action IS NULL OR btrim(_action) = '' THEN
    RAISE EXCEPTION 'log_audit_event requires a non-empty action';
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details, ip_address)
  VALUES (_user_id, _action, _entity_type, _entity_id, COALESCE(_details, '{}'::jsonb), _ip_address)
  RETURNING id INTO _new_id;

  RETURN _new_id;
END;
$$;

-- 3) Allow authenticated users to call the function (RLS on audit_logs no longer blocks INSERT
--    because the function runs as definer/owner). Revoke from anon/public for safety.
REVOKE ALL ON FUNCTION public.log_audit_event(text, text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_audit_event(text, text, text, jsonb, text) TO authenticated;
