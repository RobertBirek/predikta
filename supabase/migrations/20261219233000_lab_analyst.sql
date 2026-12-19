create table public.draw_lab_analysis (
 report_day date primary key,
 started_at timestamptz not null default now(),
 status text not null default 'running' check (status in ('running','ready','failed','budget')),
 model text, commentary text,
 check ((status='ready')=(commentary is not null))
);
alter table public.draw_lab_analysis enable row level security;
revoke all on public.draw_lab_analysis from public,anon,authenticated;
grant select,insert,update on public.draw_lab_analysis to service_role;

-- A committed claim is never replayed, even after an ambiguous provider timeout.
create function public.claim_draw_analysis() returns jsonb language plpgsql set search_path=public as $$
declare local_now timestamp:=now() at time zone 'Europe/Warsaw';
 target date:=local_now::date-1; snapshot jsonb;
begin
 update draw_lab_analysis set status='failed' where status='running' and started_at<now()-interval '10 minutes';
 if local_now::time<time '00:15' or exists(select from draw_lab_analysis where report_day=target) then return null; end if;
 if not exists(select from draw_lab_reports r where period='day' and starts=target
   and generated_at>=now()-interval '10 minutes' and generated_at>=local_now::date::timestamp at time zone 'Europe/Warsaw'
   and exists(select from jsonb_array_elements(r.games) g where (g->>'rounds')::int>0)) then return null; end if;
 select jsonb_agg(jsonb_build_object('day',r.starts,'key',g.key,'strategies',item->'strategies') order by r.starts,g.key)
 into snapshot from draw_lab_reports r cross join lateral jsonb_array_elements(r.games) item
 join draw_games g on g.id=(item->>'id')::uuid
 where r.period='day' and r.starts between target-6 and target and (item->>'rounds')::int>0;
 if snapshot is null then return null; end if;
 insert into draw_lab_analysis(report_day) values(target) on conflict do nothing;
 if not found then return null; end if;
 return jsonb_build_object('day',target,'rows',snapshot);
end $$;

-- Keep the shared provider reservation and require the approved monthly cap at reservation time.
create function public.reserve_lab_attempt(p_provider uuid,p_model text,p_feature text,p_reason text,p_bytes int,p_max int)
returns jsonb language plpgsql set search_path=public as $$
begin
 perform 1 from ai_provider_budgets where provider_id=p_provider and period='monthly'
   and hard_limit_enabled and budget_amount_pln>0 and budget_amount_pln<=10 for share;
 if not found then return jsonb_build_object('error','quota_exceeded'); end if;
 return reserve_ai_attempt(p_provider,p_model,'lab_daily',p_reason,p_bytes,p_max);
end $$;
revoke all on function public.claim_draw_analysis(),public.reserve_lab_attempt(uuid,text,text,text,int,int) from public,anon,authenticated;
grant execute on function public.claim_draw_analysis(),public.reserve_lab_attempt(uuid,text,text,text,int,int) to service_role;
