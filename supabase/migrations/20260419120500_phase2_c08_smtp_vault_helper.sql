-- Phase 2 C-08: SMTP vault helper for backend handshake tests

CREATE OR REPLACE FUNCTION public.get_smtp_password_for_runtime()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  _password text;
BEGIN
  SELECT secret
  INTO _password
  FROM vault.decrypted_secrets
  WHERE name = 'smtp_password'
  ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST
  LIMIT 1;

  RETURN _password;
END;
$$;

REVOKE ALL ON FUNCTION public.get_smtp_password_for_runtime() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_smtp_password_for_runtime() TO service_role;
