-- Krótkotrwała blokada ponowień bez treści żądań, odpowiedzi ani jawnego klucza.
create table if not exists public.ai_request_keys (
  fingerprint bytea primary key,
  expires_at timestamptz not null
);
create index if not exists ai_request_expiry on public.ai_request_keys(expires_at);
alter table public.ai_request_keys enable row level security;
revoke all on public.ai_request_keys from public, anon, authenticated;
grant select,insert,delete on public.ai_request_keys to service_role;

create or replace function public.claim_ai_request(p_user uuid,p_key text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if p_user is null or coalesce(length(btrim(p_key)),0) not between 1 and 200 then
    raise invalid_parameter_value;
  end if;
  delete from public.ai_request_keys where expires_at<=now();
  insert into public.ai_request_keys values (
    sha256(convert_to(p_user::text||':'||p_key,'UTF8')),now()+interval '24 hours'
  ) on conflict do nothing;
  return found;
end $$;

-- Rezerwacja i rozliczenie jednej odpowiedzi korzystają z identycznych stawek.
alter table public.ai_attempts add column if not exists price_quote jsonb;
create or replace function public.ai_fx_pln(p_currency text,p_at timestamptz)
returns numeric language sql stable security invoker set search_path='' as $$
  select case when p_currency='PLN' then 1 else (
    select rate from public.fx_rates
    where base_currency=p_currency and quote_currency='PLN'
      and rate_date<=(p_at at time zone 'Europe/Warsaw')::date
    order by rate_date desc,created_at desc,id desc limit 1
  ) end
$$;

create or replace function public.ai_price_quote(p_provider uuid,p_model text,p_at timestamptz)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare curr text; ip numeric; op numeric; cp numeric; fx numeric;
begin
  select i.currency,i.price,o.price,coalesce(c.price,i.price)
    into curr,ip,op,cp
  from public.ai_model_pricing i
  join public.ai_model_pricing o on o.provider_id=i.provider_id and o.model_id=i.model_id
    and o.unit_type='output_token' and o.currency=i.currency and o.valid_from<=p_at and (o.valid_to is null or o.valid_to>p_at)
  left join public.ai_model_pricing c on c.provider_id=i.provider_id and c.model_id=i.model_id
    and c.unit_type='cached_input_token' and c.currency=i.currency and c.valid_from<=p_at and (c.valid_to is null or c.valid_to>p_at)
  where i.provider_id=p_provider and i.model_id=p_model and i.unit_type='input_token'
    and i.valid_from<=p_at and (i.valid_to is null or i.valid_to>p_at);
  fx:=public.ai_fx_pln(curr,p_at);
  if curr is null or coalesce(fx,0)<=0 or least(ip,op,cp)<0 or greatest(ip,op,cp,fx)='NaN'::numeric then return null; end if;
  return jsonb_build_object('currency',curr,'fx',fx,'input',ip,'output',op,'cached',cp);
end $$;

create or replace function public.reserve_ai_attempt(p_provider uuid,p_model text,p_feature text,p_reason text,p_bytes int,p_max int)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  budget public.ai_provider_budgets; cap numeric; spent numeric; held numeric; estimate numeric;
  q jsonb; attempt uuid; moment timestamptz; month_start timestamptz; mode text;
begin
  if p_bytes is null or p_bytes<1 or p_max is null or p_max not between 1 and 8192 then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_provider::text,73));
  moment:=clock_timestamp();
  month_start:=date_trunc('month',moment at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw';
  select * into budget from public.ai_provider_budgets where provider_id=p_provider and period='monthly' for share;
  select billing_mode into strict mode from public.ai_providers where id=p_provider;
  if budget.hard_limit_enabled then
    cap:=budget.budget_amount_pln;
    if cap is null and budget.budget_amount>0 then
      cap:=budget.budget_amount*public.ai_fx_pln(budget.currency,moment);
    end if;
    if coalesce(cap,0)<=0 or cap='NaN'::numeric then return jsonb_build_object('error','quota_exceeded'); end if;
  end if;
  q:=public.ai_price_quote(p_provider,p_model,moment);
  if mode='free' or (q is null and mode='subscription' and cap is null) then
    q:='{"currency":"PLN","fx":1,"input":0,"cached":0,"output":0}';
  end if;
  if q is null then return jsonb_build_object('error','pricing_missing'); end if;
  estimate:=ceil((greatest((q->>'input')::numeric,(q->>'cached')::numeric)*p_bytes+
                  (q->>'output')::numeric*p_max)*(q->>'fx')::numeric)/1000000;
  if cap is not null then
    select coalesce((select sum(cost_pln) from public.ai_model_usage where provider_id=p_provider
      and occurred_at between month_start and moment),0),
      coalesce((select sum(reserved) from public.ai_attempts where provider_id=p_provider
        -- Utrata zapisu rozliczenia nie zwalnia rezerwacji. Na przełomie
        -- miesięcy uwzględnij też trwające wywołania z poprzednich dwóch minut.
        and ((outcome is null and started_at>=least(month_start,moment-interval '2 minutes'))
          or (outcome='usage_unknown' and started_at>=month_start))),0) into spent,held;
    if spent+held+estimate>cap or spent+held>=cap then return jsonb_build_object('error','quota_exceeded'); end if;
  end if;
  insert into public.ai_attempts(provider_id,model_id,feature,fallback_reason,reserved,price_quote)
    values(p_provider,p_model,p_feature,p_reason,estimate,q) returning id into attempt;
  return jsonb_build_object('id',attempt);
end $$;

create or replace function public.finish_ai_attempt(p_id uuid,p_category text,p_outcome text,p_input bigint,p_cached bigint,p_output bigint)
returns uuid language plpgsql security invoker set search_path='' as $$
declare a public.ai_attempts; uid uuid; q jsonb; amount numeric; moment timestamptz;
begin
  select * into strict a from public.ai_attempts where id=p_id for update;
  if a.outcome is not null then return a.usage_id; end if;
  if nullif(btrim(p_outcome),'') is null or p_input is null or p_output is null or p_cached is null
     or least(p_input,p_cached,p_output)<0 or p_cached>p_input then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(a.provider_id::text,73));
  moment:=clock_timestamp();
  if p_outcome='ok' or p_input>0 or p_output>0 then
    q:=coalesce(a.price_quote,public.ai_price_quote(a.provider_id,a.model_id,a.started_at));
    if q is null then raise invalid_parameter_value; end if;
    amount:=((p_input-p_cached)*(q->>'input')::numeric+p_cached*(q->>'cached')::numeric+
      p_output*(q->>'output')::numeric)/1000000;
    insert into public.ai_model_usage(registered_model_id,provider_id,model_id,category,input_tokens,output_tokens,
      cached_input_tokens,requests,cost_native,currency,fx_rate,cost_pln,source,external_ref,occurred_at)
    values((select id from public.ai_model_registry where provider_id=a.provider_id and source_model_id=a.model_id
      and category=p_category order by priority,id limit 1),
      a.provider_id,a.model_id,p_category,p_input-p_cached,p_output,p_cached,1,amount,q->>'currency',
      (q->>'fx')::numeric,amount*(q->>'fx')::numeric,'ingestion','attempt:'||a.id,moment)
    returning id into uid;
  end if;
  update public.ai_attempts set outcome=p_outcome,usage_id=uid where id=p_id;
  return uid;
end $$;

-- Import zewnętrzny nie może zastępować rozliczeń runtime ani zmieniać kwot przy powtórzeniu.
create or replace function public.record_ai_model_usage(
  p_provider_id uuid,p_model_id text,p_category text default null,
  p_input_tokens bigint default 0,p_output_tokens bigint default 0,p_cached_input_tokens bigint default 0,
  p_requests bigint default 1,p_credits_used numeric default 0,p_cost_native numeric default null,
  p_currency text default null,p_source text default 'ingestion',p_external_ref text default null,
  p_occurred_at timestamptz default now()
) returns uuid language plpgsql security invoker set search_path='' as $$
declare q jsonb; amount numeric:=p_cost_native; curr text:=p_currency; fx numeric; uid uuid;
begin
  if p_external_ref like 'attempt:%' or least(p_input_tokens,p_output_tokens,p_cached_input_tokens,p_requests,p_credits_used,p_cost_native)<0
    or p_occurred_at is null or p_occurred_at>clock_timestamp() then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_provider_id::text,73));
  if p_external_ref is not null then
    select id into uid from public.ai_model_usage where source=p_source and external_ref=p_external_ref
      and provider_id=p_provider_id and model_id=p_model_id;
    if found then return uid; end if;
  end if;
  if amount is null then
    q:=public.ai_price_quote(p_provider_id,p_model_id,p_occurred_at);
    if q is null or (curr is not null and curr<>q->>'currency') then raise invalid_parameter_value; end if;
    curr:=q->>'currency';
    amount:=(p_input_tokens*(q->>'input')::numeric+p_cached_input_tokens*(q->>'cached')::numeric+
      p_output_tokens*(q->>'output')::numeric)/1000000;
  end if;
  if curr is null then select default_currency into curr from public.ai_providers where id=p_provider_id; end if;
  fx:=public.ai_fx_pln(curr,p_occurred_at);
  if coalesce(fx,0)<=0 or greatest(fx,amount,p_credits_used)='NaN'::numeric then raise invalid_parameter_value; end if;
  insert into public.ai_model_usage(registered_model_id,provider_id,model_id,category,input_tokens,output_tokens,
    cached_input_tokens,requests,credits_used,cost_native,currency,fx_rate,cost_pln,source,external_ref,occurred_at)
  values((select id from public.ai_model_registry where provider_id=p_provider_id and source_model_id=p_model_id
      and (p_category is null or category=p_category) order by priority,id limit 1),
    p_provider_id,p_model_id,p_category,p_input_tokens,p_output_tokens,p_cached_input_tokens,p_requests,
    p_credits_used,amount,curr,fx,amount*fx,p_source,p_external_ref,p_occurred_at) returning id into uid;
  return uid;
end $$;

revoke all on function public.ai_fx_pln(text,timestamptz), public.ai_price_quote(uuid,text,timestamptz),
  public.claim_ai_request(uuid,text), public.record_ai_model_usage(uuid,text,text,bigint,bigint,bigint,bigint,numeric,numeric,text,text,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.ai_fx_pln(text,timestamptz), public.ai_price_quote(uuid,text,timestamptz),
  public.claim_ai_request(uuid,text), public.record_ai_model_usage(uuid,text,text,bigint,bigint,bigint,bigint,numeric,numeric,text,text,text,timestamptz)
  to service_role;
