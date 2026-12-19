create view public.ai_monthly_provider_cost with (security_invoker=true) as
select provider_id, sum(cost_pln) as cost_pln
from public.ai_model_usage
where occurred_at >= date_trunc('month',now() at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw'
  and occurred_at <= now()
group by provider_id;
revoke all on public.ai_monthly_provider_cost from public,anon,authenticated;
grant select on public.ai_monthly_provider_cost to service_role;
