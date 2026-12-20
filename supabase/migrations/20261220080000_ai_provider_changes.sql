-- Historyczne konfiguracje mogą zawierać dowolne nagłówki. Tylko Edge
-- odczytuje widok; ani konfiguracja źródłowa, ani referencje Vault nie
-- są dostępne przez bezpośredni REST użytkownika.
revoke all on public.ai_providers, public.ai_providers_safe from public, anon, authenticated;

create function public.safe_ai_config(cfg jsonb) returns jsonb
language sql immutable security invoker set search_path='' as $$
  select coalesce(jsonb_object_agg(key,value),'{}'::jsonb)
  from jsonb_each(case when jsonb_typeof(cfg)='object' then cfg else '{}'::jsonb end)
  where (key in ('sync_models','sync_pricing','sync_limits') and jsonb_typeof(value)='boolean')
     or (key='sync_schedule' and value in ('"manual"','"hourly"','"daily"'))
     or (key='budget_overflow_mode' and value in ('"warn"','"block"'))
     or (key='budget_warning_threshold' and value in ('70','85','95'))
     or (key in ('budget_monthly','budget_monthly_pln') and jsonb_typeof(value)='number' and value>='0'::jsonb)
$$;
revoke all on function public.safe_ai_config(jsonb) from public,anon,authenticated;
grant execute on function public.safe_ai_config(jsonb) to service_role;

create or replace view public.ai_providers_safe with (security_invoker=true) as
select id,name,description,provider_type,base_url,is_enabled,status,default_currency,billing_mode,
  organization_id,project_id,workspace_id,region,azure_deployment_name,public.safe_ai_config(config) as config,
  last_connection_status,last_connection_checked_at,last_connection_error,last_success_at,last_failure_at,
  last_models_sync_at,last_pricing_sync_at,created_by,created_at,updated_at,
  (secret_ref is not null and secret_ref<>'') as has_secret
from public.ai_providers;
grant select on public.ai_providers_safe to service_role;

create function public.mutate_ai_provider(p_actor uuid,p_action text,p_id uuid,p_values jsonb,p_secret text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  pid uuid:=coalesce(p_id,gen_random_uuid());
  cfg jsonb:=coalesce(p_values->'config','{}'::jsonb);
  current_provider public.ai_providers;
  next_provider public.ai_providers;
  event text;
  budget_change boolean;
begin
  if auth.role() is distinct from 'service_role' or not public.has_permission(p_actor,
     case when p_action='delete_provider' then 'ai.providers.delete' else 'ai.providers.manage' end)
    then raise insufficient_privilege; end if;
  if p_action is null or p_action not in ('create_provider','update_provider','rotate_secret','delete_provider')
     or (p_action='create_provider')<>(p_id is null)
     or jsonb_typeof(p_values) is distinct from 'object' or cfg<>public.safe_ai_config(cfg)
     or (p_secret is not null and btrim(p_secret)='')
     or (p_action='rotate_secret' and p_secret is null)
     or (p_action in ('rotate_secret','delete_provider') and p_values<>'{}')
     or (p_action='delete_provider' and p_secret is not null)
     or (p_action<>'create_provider' and p_values?'provider_type')
     or p_values-array['name','description','base_url','provider_type','default_currency','is_enabled','billing_mode',
         'organization_id','project_id','workspace_id','region','azure_deployment_name','config']<>'{}'
    then raise invalid_parameter_value; end if;

  -- Ta sama blokada co przy rezerwacji kosztu. Odczyt i zapis limitu,
  -- klucza oraz wpis audytowy mają wspólną granicę transakcji.
  perform pg_advisory_xact_lock(hashtextextended(pid::text,73));
  if p_id is not null then
    select * into strict current_provider from public.ai_providers where id=pid for update;
  end if;
  budget_change:=cfg ?| array['budget_monthly','budget_monthly_pln','budget_warning_threshold','budget_overflow_mode']
    or (p_id is not null and p_values?'default_currency' and p_values->>'default_currency' is distinct from current_provider.default_currency)
    or (p_values?'billing_mode' and p_values->>'billing_mode' is distinct from coalesce(current_provider.billing_mode,'metered'));
  if budget_change and not public.has_permission(p_actor,'ai.budget.manage') then raise insufficient_privilege; end if;

  if p_action='delete_provider' then
    delete from public.ai_providers where id=pid;
    perform public.delete_ai_provider_secret(pid);
    event:='ai_provider.deleted';
  elsif p_action='rotate_secret' then
    event:='ai_provider.secret_rotated';
  else
    next_provider:=jsonb_populate_record(current_provider,p_values);
    if p_id is null then
      insert into public.ai_providers(id,name,description,provider_type,base_url,is_enabled,default_currency,billing_mode,
        organization_id,project_id,workspace_id,region,azure_deployment_name,config,created_by)
      values(pid,next_provider.name,coalesce(next_provider.description,''),next_provider.provider_type,next_provider.base_url,
        coalesce(next_provider.is_enabled,false),coalesce(next_provider.default_currency,'USD'),coalesce(next_provider.billing_mode,'metered'),
        next_provider.organization_id,next_provider.project_id,next_provider.workspace_id,next_provider.region,
        next_provider.azure_deployment_name,cfg,p_actor) returning * into next_provider;
      event:='ai_provider.created';
    else
      update public.ai_providers set
        name=next_provider.name,description=next_provider.description,base_url=next_provider.base_url,
        is_enabled=next_provider.is_enabled,default_currency=next_provider.default_currency,billing_mode=next_provider.billing_mode,
        organization_id=next_provider.organization_id,project_id=next_provider.project_id,workspace_id=next_provider.workspace_id,
        region=next_provider.region,azure_deployment_name=next_provider.azure_deployment_name,
        config=public.safe_ai_config(current_provider.config)||cfg where id=pid;
      event:=case when p_values='{"is_enabled":true}' then 'ai_provider.enabled'
                  when p_values='{"is_enabled":false}' then 'ai_provider.disabled' else 'ai_provider.updated' end;
    end if;
    if budget_change or p_id is null then
      insert into public.ai_provider_budgets as b(provider_id,period,currency,budget_amount,budget_amount_pln,
        warning_threshold_percent,hard_limit_enabled)
      values(pid,'monthly',next_provider.default_currency,nullif((cfg->>'budget_monthly')::numeric,0),
        nullif((cfg->>'budget_monthly_pln')::numeric,0),coalesce((cfg->>'budget_warning_threshold')::int,85),
        coalesce(cfg->>'budget_overflow_mode'='block',false))
      on conflict(provider_id,period) do update set currency=excluded.currency,
        budget_amount=case when cfg?'budget_monthly' then excluded.budget_amount else b.budget_amount end,
        budget_amount_pln=case when cfg?'budget_monthly_pln' then excluded.budget_amount_pln else b.budget_amount_pln end,
        warning_threshold_percent=case when cfg?'budget_warning_threshold' then excluded.warning_threshold_percent else b.warning_threshold_percent end,
        hard_limit_enabled=case when cfg?'budget_overflow_mode' then excluded.hard_limit_enabled else b.hard_limit_enabled end;
    end if;
  end if;
  if p_secret is not null then
    perform public.upsert_ai_provider_secret(pid,p_secret);
    if p_action='update_provider' then
      perform public.log_audit_event_as(p_actor,'ai_provider.secret_rotated','ai_provider',pid::text);
    end if;
  end if;
  perform public.log_audit_event_as(p_actor,event,'ai_provider',pid::text,
    jsonb_build_object('fields',array(select jsonb_object_keys(p_values)),'budget_change',budget_change,
      'config',cfg,'secret_changed',p_secret is not null));
  return pid;
end $$;
revoke all on function public.mutate_ai_provider(uuid,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.mutate_ai_provider(uuid,text,uuid,jsonb,text) to service_role;
