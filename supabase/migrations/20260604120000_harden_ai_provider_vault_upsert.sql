-- Harden upsert_ai_provider_secret against a corrupted/undecryptable secret.
-- vault.update_secret() decrypts the EXISTING value during init; if the pgsodium
-- key ever changed, that throws "invalid ciphertext" and makes it impossible to
-- set a new key from the UI. Replace update with delete + create, which re-encrypts
-- from scratch and self-heals a corrupted secret. secret_ref stores the name (not
-- the vault id), so recreating the row under the same name is transparent.

CREATE OR REPLACE FUNCTION public.upsert_ai_provider_secret(p_provider_id uuid, p_secret text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  _secret_name text := 'ai_provider_' || p_provider_id::text;
BEGIN
  DELETE FROM vault.secrets WHERE name = _secret_name;
  PERFORM vault.create_secret(p_secret, _secret_name);

  UPDATE public.ai_providers
  SET secret_ref = _secret_name
  WHERE id = p_provider_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_ai_provider_secret(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_ai_provider_secret(uuid, text) TO service_role;
