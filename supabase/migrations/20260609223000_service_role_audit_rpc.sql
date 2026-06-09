-- Allow trusted service-role flows to write audit logs with explicit actor id.

CREATE OR REPLACE FUNCTION public.log_audit_event_as(
  _actor_id uuid,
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
  _new_id uuid;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'log_audit_event_as requires service_role';
  END IF;

  IF _actor_id IS NULL THEN
    RAISE EXCEPTION 'log_audit_event_as requires actor id';
  END IF;

  IF _action IS NULL OR btrim(_action) = '' THEN
    RAISE EXCEPTION 'log_audit_event_as requires a non-empty action';
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details, ip_address)
  VALUES (_actor_id, _action, _entity_type, _entity_id, COALESCE(_details, '{}'::jsonb), _ip_address)
  RETURNING id INTO _new_id;

  RETURN _new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_audit_event_as(uuid, text, text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_audit_event_as(uuid, text, text, text, jsonb, text) TO service_role;
