-- Fix: upsert_ai_provider_secret failed with "permission denied for function
-- _crypto_aead_det_noncegen". The original helper wrote to vault.secrets directly,
-- which evaluates the nonce column default (vault._crypto_aead_det_noncegen())
-- under the definer's privileges — not granted on Vault's internal crypto helpers.
-- Switch to the supported Vault API (create_secret/update_secret), which performs
-- encryption with the correct internal privileges.

CREATE OR REPLACE FUNCTION public.upsert_ai_provider_secret(
  p_provider_id uuid,
  p_secret      text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  _secret_name text := 'ai_provider_' || p_provider_id::text;
  _existing_id uuid;
BEGIN
  SELECT id INTO _existing_id
  FROM vault.secrets
  WHERE name = _secret_name
  LIMIT 1;

  IF _existing_id IS NOT NULL THEN
    PERFORM vault.update_secret(_existing_id, p_secret);
  ELSE
    PERFORM vault.create_secret(p_secret, _secret_name);
  END IF;

  UPDATE public.ai_providers
  SET secret_ref = _secret_name
  WHERE id = p_provider_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_ai_provider_secret(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_ai_provider_secret(uuid, text) TO service_role;
