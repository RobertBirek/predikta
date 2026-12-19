alter table public.draw_sync_jobs add column heartbeat_at timestamptz;
create index draw_jobs_running_heartbeat on public.draw_sync_jobs(heartbeat_at) where status='running';

create function public.check_draw_workers(p_active uuid[]) returns integer
language plpgsql set search_path=public as $$
declare expired integer;
begin
 update draw_sync_jobs set heartbeat_at=clock_timestamp()
 where status='running' and id=any(p_active) and finished_at is null;
 update draw_sync_jobs set status='failed',finished_at=clock_timestamp(),
   error_message='Synchronizacja przerwana. Brak sygnału aktywności przez 5 minut.'
 where status='running' and finished_at is null
   and job_type in ('results_sync','prizes_sync','jackpots_sync','highest_wins_sync')
   and coalesce(heartbeat_at,started_at,created_at)<clock_timestamp()-interval '5 minutes';
 get diagnostics expired=row_count;
 return expired;
end $$;

create table public.draw_lab_reports(
 period text not null check(period in ('day','week')),
 starts date not null, ends date not null,
 generated_at timestamptz not null default now(), games jsonb not null,
 primary key(period,starts)
);
alter table public.draw_lab_reports enable row level security;
revoke all on public.draw_lab_reports from public,anon,authenticated;
grant select,insert,update on public.draw_lab_reports to service_role;

-- Calendar days and Monday-based weeks. Recompute the previous window for late results.
create function public.refresh_draw_lab_reports() returns void
language plpgsql set search_path=public as $$
declare today date:=(now() at time zone 'Europe/Warsaw')::date;
begin
 if not pg_try_advisory_xact_lock(47302199) then return; end if;
 with windows(period,starts,ends) as (
   select p,(date_trunc(p,today::timestamp)::date - i*n),
          (date_trunc(p,today::timestamp)::date - i*n + n-1)
   from (values('day',1),('week',7)) v(p,n) cross join generate_series(0,1) i
 ), eligible as materialized (
   select r.game_id,r.picks,d.draw_date,d.main_numbers,g.main_numbers_max as pool
   from draw_lab_rounds r join draw_games g on g.id=r.game_id and g.is_active
   join draw_results d on d.id=r.result_id and d.game_id=r.game_id
   left join draw_result_reviews x on x.result_id=d.id
   where d.draw_date>r.saved_at and d.draw_date<=now()
     and d.draw_date>=((today-13)::timestamp at time zone 'Europe/Warsaw')
     and (x.result_id is null or x.reason='tiers')
     and cardinality(d.main_numbers)=case when g.key in ('keno','multi_multi') then 20 else g.main_numbers_count end
     and (select count(distinct n) from unnest(d.main_numbers) n where n between 1 and g.main_numbers_max)=cardinality(d.main_numbers)
 ), scores as materialized (
   select e.game_id,e.draw_date,p.key as method,
     (select count(*) from jsonb_array_elements_text(p.value) n where n::int=any(e.main_numbers)) hits,
     jsonb_array_length(p.value)*cardinality(e.main_numbers)::numeric/e.pool as expected
   from eligible e cross join lateral jsonb_each(e.picks) p
 ), totals as (
   select w.period,w.starts,s.game_id,s.method,count(*) checks,sum(hits) hits,max(hits) peak,
     round(avg(expected),6) baseline,max(s.draw_date) last_draw
   from windows w join scores s on (s.draw_date at time zone 'Europe/Warsaw')::date between w.starts and w.ends
   group by 1,2,3,4
 ), per_game as (
   select w.period,w.starts,w.ends,g.id,g.name,g.ui_order,coalesce(max(t.checks),0) rounds,max(t.last_draw) last_draw,
     coalesce(jsonb_agg(jsonb_build_object('name',method,'checks',checks,'hits',hits,'peak',peak,'baseline',baseline)
          order by hits::numeric/checks desc,method) filter(where t.method is not null),'[]') strategies
   from windows w cross join draw_games g left join totals t on t.period=w.period and t.starts=w.starts and t.game_id=g.id
   where g.is_active group by w.period,w.starts,w.ends,g.id
 )
 insert into draw_lab_reports(period,starts,ends,games)
 select period,starts,ends,jsonb_agg(jsonb_build_object('id',id,'name',name,'rounds',rounds,'last_draw',last_draw,'strategies',strategies) order by ui_order,name)
 from per_game group by period,starts,ends
 on conflict(period,starts) do update set games=excluded.games, generated_at=now();
end $$;
revoke all on function public.check_draw_workers(uuid[]), public.refresh_draw_lab_reports() from public,anon,authenticated;
grant execute on function public.check_draw_workers(uuid[]), public.refresh_draw_lab_reports() to service_role;
select public.refresh_draw_lab_reports();
