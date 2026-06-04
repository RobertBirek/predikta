-- Phase 12b: AI Providers — billing mode
-- How a provider settles cost: metered (per token/request), subscription (flat),
-- credits (consumable balance), prepaid (top-up), or free (local runtime).

ALTER TABLE public.ai_providers
  ADD COLUMN billing_mode text NOT NULL DEFAULT 'metered'
  CONSTRAINT ai_providers_billing_mode_check CHECK (billing_mode IN (
    'metered', 'subscription', 'credits', 'prepaid', 'free'
  ));

-- Rebuild ai_providers_safe to expose billing_mode (still never exposes secret_ref).
DROP VIEW IF EXISTS public.ai_providers_safe;

CREATE VIEW public.ai_providers_safe WITH (security_invoker = on) AS
  SELECT
    id,
    name,
    description,
    provider_type,
    base_url,
    is_enabled,
    status,
    default_currency,
    billing_mode,
    organization_id,
    project_id,
    workspace_id,
    region,
    azure_deployment_name,
    config,
    last_connection_status,
    last_connection_checked_at,
    last_connection_error,
    last_success_at,
    last_failure_at,
    last_models_sync_at,
    last_pricing_sync_at,
    created_by,
    created_at,
    updated_at,
    (secret_ref IS NOT NULL AND secret_ref != '') AS has_secret
  FROM public.ai_providers;

COMMENT ON VIEW public.ai_providers_safe IS
  'Safe projection of ai_providers — secret_ref is never returned; has_secret indicates whether an API key is stored.';
