-- Limit w walucie bazowej jest przeliczany przy rezerwacji po aktualnym kursie.
-- Wskaźnik użycia odwraca ten sam przelicznik; brak kursu pozostawia NULL.
create or replace view public.ai_monthly_provider_cost with (security_invoker=true) as
with t as materialized (select clock_timestamp() as moment),
monthly as (
  select u.provider_id, sum(u.cost_pln) as cost_pln
  from public.ai_model_usage u cross join t
  where u.occurred_at >= date_trunc('month',t.moment at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw'
    and u.occurred_at <= t.moment
  group by u.provider_id
)
select m.provider_id, m.cost_pln,
  m.cost_pln / nullif(public.ai_fx_pln(p.default_currency,t.moment),0) as cost_base
from monthly m join public.ai_providers p on p.id=m.provider_id cross join t;
revoke all on public.ai_monthly_provider_cost from public,anon,authenticated;
grant select on public.ai_monthly_provider_cost to service_role;
