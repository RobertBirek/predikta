-- P0 C-03: audit_logs must be backend-insert only

DROP POLICY IF EXISTS "Authenticated users can insert audit logs" ON public.audit_logs;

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
  _actor_id uuid;
  _audit_id uuid;
BEGIN
  _actor_id := auth.uid();

  IF _actor_id IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF _action IS NULL OR btrim(_action) = '' THEN
    RAISE EXCEPTION 'validation_error: action is required';
  END IF;

  INSERT INTO public.audit_logs (
    user_id,
    action,
    entity_type,
    entity_id,
    details,
    ip_address
  )
  VALUES (
    _actor_id,
    btrim(_action),
    NULLIF(btrim(COALESCE(_entity_type, '')), ''),
    NULLIF(btrim(COALESCE(_entity_id, '')), ''),
    COALESCE(_details, '{}'::jsonb),
    NULLIF(btrim(COALESCE(_ip_address, '')), '')
  )
  RETURNING id INTO _audit_id;

  RETURN _audit_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_audit_event(text, text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_audit_event(text, text, text, jsonb, text) TO authenticated;