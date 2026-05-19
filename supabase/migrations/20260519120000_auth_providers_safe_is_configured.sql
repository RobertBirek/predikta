
-- Add is_configured computed column to auth_providers_safe view.
-- is_configured = true when config->>'client_id' is non-null and non-empty string.
-- Does NOT expose secret values — only a boolean derived predicate.
DROP VIEW IF EXISTS public.auth_providers_safe;
CREATE VIEW public.auth_providers_safe
  WITH (security_invoker = true) AS
  SELECT
    id,
    provider_name,
    provider_type,
    is_enabled,
    display_order,
    (config->>'client_id' IS NOT NULL AND config->>'client_id' <> '') AS is_configured
  FROM public.auth_providers;
