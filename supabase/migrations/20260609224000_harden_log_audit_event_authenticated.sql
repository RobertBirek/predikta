-- Harden authenticated audit RPC to prevent arbitrary event forgery.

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
  _entity_user_id uuid;
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'log_audit_event requires an authenticated user';
  END IF;

  IF _action IS NULL OR btrim(_action) = '' THEN
    RAISE EXCEPTION 'log_audit_event requires a non-empty action';
  END IF;

  IF _action IN ('user.login', 'user.logout', 'profile.updated') THEN
    IF COALESCE(_details, '{}'::jsonb) IS NOT NULL AND jsonb_typeof(COALESCE(_details, '{}'::jsonb)) <> 'object' THEN
      RAISE EXCEPTION 'log_audit_event requires object details payload';
    END IF;

    IF _action IN ('user.login', 'user.logout') THEN
      IF COALESCE(_entity_type, '') <> 'user' THEN
        RAISE EXCEPTION '% requires entity_type=user', _action;
      END IF;

      IF _entity_id IS NULL OR btrim(_entity_id) = '' THEN
        RAISE EXCEPTION '% requires entity_id', _action;
      END IF;

      BEGIN
        _entity_user_id := _entity_id::uuid;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION '% requires entity_id to be UUID', _action;
      END;

      IF _entity_user_id <> _user_id THEN
        RAISE EXCEPTION '% can only be logged for current user', _action;
      END IF;
    ELSIF _action = 'profile.updated' THEN
      IF _entity_type IS NOT NULL AND _entity_type <> 'profile' THEN
        RAISE EXCEPTION 'profile.updated only allows entity_type=profile';
      END IF;

      IF _entity_id IS NOT NULL AND btrim(_entity_id) <> '' THEN
        BEGIN
          _entity_user_id := _entity_id::uuid;
        EXCEPTION WHEN OTHERS THEN
          RAISE EXCEPTION 'profile.updated requires entity_id to be UUID when provided';
        END;

        IF _entity_user_id <> _user_id THEN
          RAISE EXCEPTION 'profile.updated can only be logged for current user';
        END IF;
      END IF;
    END IF;
  ELSE
    RAISE EXCEPTION 'action % is not allowed via authenticated log_audit_event', _action;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details, ip_address)
  VALUES (_user_id, _action, _entity_type, _entity_id, COALESCE(_details, '{}'::jsonb), NULL)
  RETURNING id INTO _new_id;

  RETURN _new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_audit_event(text, text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_audit_event(text, text, text, jsonb, text) TO authenticated;
