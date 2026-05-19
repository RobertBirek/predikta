-- Phase 12: AI Providers Foundation — vault helper functions
-- All three functions are SECURITY DEFINER and accessible to service_role only.
-- Secret name format: 'ai_provider_<provider_id>' (one secret per provider).

-- Store or update an AI provider API key in Supabase Vault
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
  -- Check if a secret with this name already exists
  SELECT id INTO _existing_id
  FROM vault.secrets
  WHERE name = _secret_name
  LIMIT 1;

  IF _existing_id IS NOT NULL THEN
    UPDATE vault.secrets
    SET secret = p_secret
    WHERE id = _existing_id;
  ELSE
    INSERT INTO vault.secrets (name, secret)
    VALUES (_secret_name, p_secret);
  END IF;

  -- Store the vault secret name as the reference (never the raw key)
  UPDATE public.ai_providers
  SET secret_ref = _secret_name
  WHERE id = p_provider_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_ai_provider_secret(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_ai_provider_secret(uuid, text) TO service_role;

-- Retrieve the decrypted API key for a provider (backend use only)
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
  SELECT secret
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

-- Remove the API key secret when a provider is deleted
CREATE OR REPLACE FUNCTION public.delete_ai_provider_secret(
  p_provider_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  _secret_name text := 'ai_provider_' || p_provider_id::text;
BEGIN
  DELETE FROM vault.secrets
  WHERE name = _secret_name;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_ai_provider_secret(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_ai_provider_secret(uuid) TO service_role;
