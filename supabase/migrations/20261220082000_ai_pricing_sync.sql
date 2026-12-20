-- Publish a catalog once per job, under the manual pricing/budget lock.
create function public.commit_ai_pricing_sync(
  p_actor uuid,p_provider uuid,p_job uuid,p_prices jsonb,p_version text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  job public.ai_provider_sync_jobs;
  existing integer; models integer; saved integer; summary jsonb; synced timestamptz;
begin
  if auth.role() is distinct from 'service_role' or public.has_permission(p_actor,'ai.providers.sync') is not true
    then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_provider::text,73));
  select * into strict job from public.ai_provider_sync_jobs
    where id=p_job and provider_id=p_provider and created_by=p_actor and job_type='sync_pricing' for update;
  if job.status='success' then return job.result; end if;
  if job.status<>'running' or jsonb_typeof(p_prices) is distinct from 'array' or jsonb_array_length(p_prices)=0
    then raise invalid_parameter_value; end if;

  synced:=clock_timestamp();
  select count(p.id),count(distinct x.model_id) into existing,models
    from jsonb_to_recordset(p_prices) x(model_id text,unit_type text)
    left join public.ai_model_pricing p on p.provider_id=p_provider and p.model_id=x.model_id and p.unit_type=x.unit_type;
  insert into public.ai_model_pricing(provider_id,model_id,unit_type,price,currency,price_pln,
    fx_rate,fx_rate_date,source,raw_pricing,valid_from)
    select p_provider,x.model_id,x.unit_type,x.price,x.currency,x.price_pln,x.fx_rate,x.fx_rate_date,
      'public_parser',jsonb_build_object('catalog_version',p_version),synced
    from jsonb_to_recordset(p_prices) x(model_id text,unit_type text,price numeric,currency text,
      price_pln numeric,fx_rate numeric,fx_rate_date date)
  on conflict(provider_id,model_id,unit_type) do update set
    price=excluded.price,currency=excluded.currency,price_pln=excluded.price_pln,fx_rate=excluded.fx_rate,
    fx_rate_date=excluded.fx_rate_date,source=excluded.source,raw_pricing=excluded.raw_pricing,
    source_url=null,valid_from=excluded.valid_from,valid_to=null;
  get diagnostics saved=row_count;
  if saved<>jsonb_array_length(p_prices) then raise check_violation; end if;

  update public.ai_providers set last_pricing_sync_at=synced where id=p_provider;
  if not found then raise no_data_found; end if;
  summary:=jsonb_build_object('success',true,'pricing_added',saved-existing,'pricing_updated',existing,
    'total',saved,'models_in_catalog',models,'source','public_parser','catalog_version',p_version,
    'fx_rate',p_prices->0->'fx_rate','fx_rate_date',p_prices->0->'fx_rate_date');
  update public.ai_provider_sync_jobs set status='success',finished_at=synced,result=summary
    where id=p_job and status='running';
  if not found then raise no_data_found; end if;
  if public.log_audit_event_as(p_actor,'ai_provider.pricing_synced','ai_provider',p_provider::text,summary) is null
    then raise check_violation; end if;
  return summary;
end $$;
revoke all on function public.commit_ai_pricing_sync(uuid,uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.commit_ai_pricing_sync(uuid,uuid,uuid,jsonb,text) to service_role;
