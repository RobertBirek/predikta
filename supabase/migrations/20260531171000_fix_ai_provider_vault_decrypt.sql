-- Fix: get_ai_provider_api_key_for_runtime returned the encrypted ciphertext
-- instead of the plaintext API key, so connection tests/syncs sent an invalid
-- "Bearer <ciphertext>" header. vault.decrypted_secrets exposes both `secret`
-- (ciphertext) and `decrypted_secret` (plaintext) — select the latter.

CREATE OR REPLACE FUNCTION public.get_ai_provider_api_key_for_runtime(
  p_provider_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  _secret_name text := 'ai_provider_' || p_provider_id::text;
  _api_key     text;
BEGIN
  SELECT decrypted_secret
  INTO _api_key
  FROM vault.decrypted_secrets
  WHERE name = _secret_name
  ORDER BY created_at DESC
  LIMIT 1;

  RETURN _api_key;
END;
$$;

REVOKE ALL ON FUNCTION public.get_ai_provider_api_key_for_runtime(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_ai_provider_api_key_for_runtime(uuid) TO service_role;
