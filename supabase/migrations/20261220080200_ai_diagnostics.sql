-- Starsze błędy sieciowe mogły zawierać URL z danymi uwierzytelniającymi.
-- UI odczytuje zdarzenia przez Edge, bez historycznych komunikatów i payloadów.
revoke all on public.ai_provider_sync_jobs from public, anon, authenticated;
create or replace view public.ai_providers_safe with (security_invoker=true) as
select id,name,description,provider_type,
  case when base_url ~* '^https://[^/@?#[:space:]]+(/[^?#[:space:]]*)?$' then base_url end as base_url,
  is_enabled,status,default_currency,billing_mode,
  organization_id,project_id,workspace_id,region,azure_deployment_name,public.safe_ai_config(config) as config,
  last_connection_status,last_connection_checked_at,
  case when last_connection_error is not null then
    case when last_connection_status='secret_missing' then 'Brak klucza API'
         else 'Nie udało się połączyć z dostawcą.' end
  end as last_connection_error,
  last_success_at,last_failure_at,last_models_sync_at,last_pricing_sync_at,created_by,created_at,updated_at,
  (secret_ref is not null and secret_ref<>'') as has_secret
from public.ai_providers;
notify pgrst,'reload schema';
