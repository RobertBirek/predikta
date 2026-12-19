-- Only the runtime can reserve funds. No prompts or user identifiers are stored.
create table public.ai_attempts (
 id uuid primary key default gen_random_uuid(),
 provider_id uuid not null references public.ai_providers(id) on delete cascade,
 model_id text not null,
 feature text not null,
 fallback_reason text,
 started_at timestamptz not null default clock_timestamp(),
 reserved numeric not null default 0,
 outcome text,
 usage_id uuid references public.ai_model_usage(id) on delete set null
);
create index ai_attempts_pending on public.ai_attempts(provider_id,started_at) where outcome is null;
create unique index ai_attempts_usage on public.ai_attempts(usage_id);
alter table public.ai_attempts enable row level security;
revoke all on public.ai_attempts from public,anon,authenticated;
grant select,insert,update on public.ai_attempts to service_role;

create function public.reserve_ai_attempt(p_provider uuid,p_model text,p_feature text,p_reason text,p_bytes int,p_max int)
returns jsonb language plpgsql set search_path=public as $$
declare
 cap numeric; spent numeric; held numeric; estimate numeric:=0;
 ip numeric; op numeric; fx numeric; curr text; attempt uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_provider::text, 73));
 select budget_amount_pln into cap from ai_provider_budgets
 where provider_id=p_provider and period='monthly' and hard_limit_enabled;
 if cap>0 then
   select default_currency into curr from ai_providers where id=p_provider;
   select max(price) filter(where unit_type='input_token'),max(price) filter(where unit_type='output_token')
   into ip,op from ai_model_pricing where provider_id=p_provider and model_id=p_model
     and valid_to is null and currency=curr;
   if curr='PLN' then fx:=1;
   else select rate into fx from fx_rates where base_currency=curr and quote_currency='PLN' order by rate_date desc limit 1;
   end if;
   if ip is null or op is null or coalesce(fx,0)<=0 then return jsonb_build_object('error','pricing_missing'); end if;
   estimate:=ceil((ip*p_bytes+op*p_max)*fx)/1000000;
   -- A single snapshot covers both posted costs and pending holds.
   select coalesce((select sum(cost_pln) from ai_model_usage where provider_id=p_provider
     and occurred_at >= date_trunc('month',clock_timestamp() at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw'
     and occurred_at <= clock_timestamp()),0),
     coalesce((select sum(reserved) from ai_attempts where provider_id=p_provider and outcome is null
       and started_at>clock_timestamp()-interval '2 minutes'),0) into spent,held;
   if spent+held+estimate>cap or spent+held>=cap then return jsonb_build_object('error','quota_exceeded'); end if;
 end if;
 insert into ai_attempts(provider_id,model_id,feature,fallback_reason,reserved)
 values(p_provider,p_model,p_feature,p_reason,estimate) returning id into attempt;
 return jsonb_build_object('id',attempt);
end $$;

create function public.finish_ai_attempt(p_id uuid,p_category text,p_outcome text,p_input bigint,p_cached bigint,p_output bigint)
returns uuid language plpgsql set search_path=public as $$
declare a ai_attempts; uid uuid; c bigint:=least(p_cached,p_input);
begin
 select * into strict a from ai_attempts where id=p_id for update;
 if a.outcome is not null then return a.usage_id; end if;
 if p_outcome='ok' or p_input+p_output>0 then
   if not exists(select from ai_model_pricing where provider_id=a.provider_id and model_id=a.model_id
     and unit_type='cached_input_token' and valid_to is null) then c:=0; end if;
   uid:=record_ai_model_usage(a.provider_id,a.model_id,p_category,p_input-c,p_output,c,1,0,null,null,
     'ingestion','attempt:'||a.id,clock_timestamp());
 end if;
 update ai_attempts set outcome=p_outcome,usage_id=uid where id=p_id;
 return uid;
end $$;

create function public.ai_activity(p_from timestamptz,p_to timestamptz)
returns jsonb language sql stable set search_path=public as $$
 select jsonb_build_object('events',coalesce((select jsonb_agg(t) from (
 select u.provider_id,u.model_id,coalesce(a.feature,'other') as feature,
 sum(u.input_tokens+u.cached_input_tokens) as input_tokens,sum(u.cached_input_tokens) as cached_input_tokens,
 sum(u.output_tokens) as output_tokens,sum(u.cost_pln) as cost_pln,sum(u.credits_used) as credits_used,sum(u.requests) as requests
 from ai_model_usage u left join ai_attempts a on a.usage_id=u.id
 where (p_from is null or u.occurred_at>=p_from) and (p_to is null or u.occurred_at<=p_to)
 group by 1,2,3) t),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(t) from (
 select started_at,feature,model_id,fallback_reason,coalesce(outcome,case when started_at<now()-interval '2 minutes' then 'expired' else 'pending' end) as outcome
 from ai_attempts where (p_from is null or started_at>=p_from) and (p_to is null or started_at<=p_to)
 and (fallback_reason is not null or outcome is distinct from 'ok')
 order by started_at desc limit 20) t),'[]'::jsonb))
$$;
revoke all on function public.reserve_ai_attempt(uuid,text,text,text,int,int),public.finish_ai_attempt(uuid,text,text,bigint,bigint,bigint),public.ai_activity(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.reserve_ai_attempt(uuid,text,text,text,int,int),public.finish_ai_attempt(uuid,text,text,bigint,bigint,bigint),public.ai_activity(timestamptz,timestamptz) to service_role;
