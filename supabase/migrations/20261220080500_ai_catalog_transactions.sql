-- Każda ręczna edycja cennika zastępuje cały zestaw stawek jednego modelu.
-- Błąd dowolnego wiersza lub audytu musi przywrócić poprzedni komplet.
create function public.replace_ai_model_pricing(
  p_actor uuid, p_provider uuid, p_model text, p_prices jsonb
) returns integer language plpgsql security invoker set search_path='' as $$
declare
  model uuid;
  units text[];
  removed text[];
  saved integer;
begin
  if auth.role() is distinct from 'service_role' or public.has_permission(p_actor,'ai.pricing.manage') is not true
    then raise insufficient_privilege; end if;
  if jsonb_typeof(p_prices) is distinct from 'array' or jsonb_array_length(p_prices)>13
    then raise invalid_parameter_value; end if;
  if exists (
    select from jsonb_array_elements(p_prices) as items(item)
    where jsonb_typeof(item->'price') is distinct from 'number'
       or (item->>'price')::numeric not between 0 and 9999999999.99999999
       or coalesce(item->>'currency','') !~ '^[A-Za-z]{3}$'
  ) then raise invalid_parameter_value; end if;
  units:=array(select distinct item->>'unit_type' from jsonb_array_elements(p_prices) as items(item));
  if cardinality(units)<>jsonb_array_length(p_prices) or array_position(units,null) is not null
    then raise invalid_parameter_value; end if;

  -- Wspólna blokada z reserve_ai_attempt i mutate_ai_provider.
  perform pg_advisory_xact_lock(hashtextextended(p_provider::text,73));
  select id into strict model from public.ai_provider_models
    where provider_id=p_provider and model_id=p_model for update;
  with deleted as (
    delete from public.ai_model_pricing
      where provider_id=p_provider and model_id=p_model and not (unit_type=any(units))
      returning unit_type
  ) select array(select unit_type from deleted) into removed;

  insert into public.ai_model_pricing(provider_id,model_id,unit_type,price,currency,source,raw_pricing)
    select p_provider,p_model,x.unit_type,x.price,upper(x.currency),'manual',jsonb_build_object('edited_manually_at',now())
    from jsonb_to_recordset(p_prices) as x(unit_type text,price numeric,currency text)
  on conflict(provider_id,model_id,unit_type) do update set
    price=excluded.price,currency=excluded.currency,source=excluded.source,raw_pricing=excluded.raw_pricing,
    price_pln=null,fx_rate=null,fx_rate_date=null,source_url=null,valid_from=excluded.valid_from,valid_to=null;
  get diagnostics saved=row_count;
  if saved<>cardinality(units) then raise check_violation; end if;
  perform public.log_audit_event_as(p_actor,'ai_model_pricing.updated','ai_provider',model::text,
    jsonb_build_object('provider_id',p_provider,'model_id',p_model,'unit_types',units,'removed_unit_types',removed));
  return saved;
end $$;
revoke all on function public.replace_ai_model_pricing(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.replace_ai_model_pricing(uuid,uuid,text,jsonb) to service_role;

-- Panel przesyła pełną kolejność kategorii. Zablokuj wiersze w stałej
-- kolejności i odrzuć nieaktualną listę, duplikaty oraz obce identyfikatory.
create function public.reorder_ai_models(p_actor uuid,p_category text,p_ordered_ids uuid[])
returns integer language plpgsql security invoker set search_path='' as $$
declare
  expected integer;
  saved integer;
begin
  if auth.role() is distinct from 'service_role' or public.has_permission(p_actor,'ai.models.manage') is not true
    then raise insufficient_privilege; end if;
  if coalesce(cardinality(p_ordered_ids),0)=0 then raise invalid_parameter_value; end if;
  perform id from public.ai_model_registry where category=p_category order by id for update;
  get diagnostics expected=row_count;
  if expected<>cardinality(p_ordered_ids) then raise invalid_parameter_value; end if;
  update public.ai_model_registry r set priority=sequence.position*10
    from unnest(p_ordered_ids) with ordinality as sequence(id,position)
    where r.category=p_category and r.id=sequence.id;
  get diagnostics saved=row_count;
  if saved<>expected then raise invalid_parameter_value; end if;
  perform public.log_audit_event_as(p_actor,'ai_model.reordered','ai_provider',null,
    jsonb_build_object('category',p_category,'count',saved));
  return saved;
end $$;
revoke all on function public.reorder_ai_models(uuid,text,uuid[]) from public,anon,authenticated;
grant execute on function public.reorder_ai_models(uuid,text,uuid[]) to service_role;
notify pgrst,'reload schema';
