-- Phase 12: AI Providers Foundation — safe view (excludes secret_ref)
-- security_invoker = on: RLS of the underlying ai_providers table applies,
-- so only callers with ai.providers.read permission can SELECT rows.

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
