begin;
set local plpgsql.check_asserts=on;
set local time zone 'Europe/Warsaw';
insert into public.ai_providers(id,name,provider_type,default_currency)
values ('00000000-0000-4000-8000-000000000075','Usage test','openai_compatible','USD');
insert into public.ai_provider_budgets(provider_id,period,currency,budget_amount,budget_amount_pln,hard_limit_enabled)
values ('00000000-0000-4000-8000-000000000075','monthly','USD',1,null,true);
insert into public.fx_rates(base_currency,rate,rate_date,source)
values ('USD',4,current_date,'test'),('USD',99,current_date+1,'test');
insert into public.ai_model_pricing(provider_id,model_id,unit_type,price,currency)
select '00000000-0000-4000-8000-000000000075', 'x', unit, price, currency
from (values('input_token',200,'USD'),('output_token',200,'USD'),('cached_input_token',1,'EUR')) t(unit,price,currency);
set local role service_role;
do $$
declare pid uuid:='00000000-0000-4000-8000-000000000075'; a uuid; u uuid;
begin
  assert reserve_ai_attempt(pid,'x','result',null,3000,3000)->>'error'='quota_exceeded','brak egzekwowania budżetu w walucie dostawcy';
  a:=(reserve_ai_attempt(pid,'x','result',null,2000,2000)->>'id')::uuid;
  assert a is not null;
  assert (select reserved=3.2 from ai_attempts where id=a);
  assert reserve_ai_attempt(pid,'x','result',null,2000,2000)->>'error'='quota_exceeded';
  update ai_model_pricing set price=700 where provider_id=pid;
  u:=finish_ai_attempt(a,'chat','ok',1000,500,500);
  assert u is not null and finish_ai_attempt(a,'chat','ok',1000,500,500)=u;
  assert (select count(*)=1 and min(cost_native)=0.3 and min(cost_pln)=1.2 and min(fx_rate)=4 from ai_model_usage where provider_id=pid);
  assert (select cost_base=0.3 from public.ai_monthly_provider_cost where provider_id=pid);
  assert public.record_ai_model_usage(pid,'x',p_cost_native=>0.1,p_currency=>'USD',p_external_ref=>'import')
    = public.record_ai_model_usage(pid,'x',p_cost_native=>0.5,p_currency=>'USD',p_external_ref=>'import');
  assert (select sum(cost_pln)=1.6 from public.ai_model_usage where provider_id=pid);
  begin
    perform record_ai_model_usage(pid,'x',p_cost_native=>0,p_external_ref=>'attempt:'||a);
    raise exception 'nadpisano rozliczenie';
  exception when invalid_parameter_value then null; end;
  update ai_provider_budgets set budget_amount=null where provider_id=pid;
  assert reserve_ai_attempt(pid,'x','result',null,1,1)->>'error'='quota_exceeded';
  update ai_provider_budgets set budget_amount_pln=30 where provider_id=pid;
  a:=(reserve_ai_attempt(pid,'x','result',null,1000,1000)->>'id')::uuid;
  assert a is not null;
  -- Przerwane rozliczenie: brak wyniku RPC nie dowodzi, że dostawca nic nie naliczył.
  update ai_attempts set started_at=greatest(now()-interval '3 minutes',date_trunc('month',now())) where id=a;
  assert reserve_ai_attempt(pid,'x','result',null,6000,3000)->>'error'='quota_exceeded','utracone rozliczenie zwolniło budżet';
  perform finish_ai_attempt(a,'chat','usage_unknown',0,0,0);
  assert reserve_ai_attempt(pid,'x','result',null,6000,3000)->>'error'='quota_exceeded';
  update ai_attempts set started_at=date_trunc('month',now())-interval '5 minutes' where id=a;
  assert reserve_ai_attempt(pid,'x','result',null,6000,3000)->>'id' is not null;
  update ai_model_pricing set currency='EUR' where provider_id=pid and unit_type='input_token';
  assert reserve_ai_attempt(pid,'x','result',null,1,1)->>'error'='pricing_missing';
  assert public.claim_ai_request(pid,'one');
  assert not public.claim_ai_request(pid,'one');
  assert public.claim_ai_request(gen_random_uuid(),'one');
  assert not has_function_privilege('authenticated','public.claim_ai_request(uuid,text)','execute');
  assert not has_function_privilege('authenticated','public.finish_ai_attempt(uuid,text,text,bigint,bigint,bigint)','execute');
  assert not has_function_privilege('anon','public.reserve_ai_attempt(uuid,text,text,text,int,int)','execute');
end $$;
rollback;
