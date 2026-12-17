begin;
-- Czasy wyników w Europe/Warsaw na podstawie pełnego tygodnia 10–16 XII.
-- To oddzielny kalendarz od planowanych godzin losowań w interfejsie.
create table public.draw_result_calendar (
  game_key text not null,
  valid_from date not null, valid_until date,
  weekday smallint not null check(weekday between 0 and 6),
  slot time not null,
  primary key(game_key,valid_from,weekday,slot),
  check (valid_until is null or valid_until >= valid_from)
);
create table public.draw_calendar_exceptions (
  game_key text not null, day date not null, slot time not null, expected boolean not null,
  primary key(game_key,day,slot)
);
alter table public.draw_result_calendar enable row level security;
alter table public.draw_calendar_exceptions enable row level security;
revoke all on public.draw_result_calendar, public.draw_calendar_exceptions from public, anon, authenticated;
grant select on public.draw_result_calendar, public.draw_calendar_exceptions to service_role;
insert into public.draw_result_calendar(game_key,valid_from,weekday,slot)
select game_key,'2026-12-10',weekday,slot::time
from (values
 ('lotto','22:00','22:00',array[2,4,6]),('lotto_plus','22:00','22:00',array[2,4,6]),
 ('eurojackpot','19:30','19:30',array[2,5]),('mini_lotto','22:00','22:00',null),
 ('ekstra_pensja','22:00','22:00',null),('ekstra_premia','22:00','22:00',null),
 ('multi_multi','14:00','14:00',null),('multi_multi','22:00','22:00',null),
 ('kaskada','14:00','14:00',null),('kaskada','22:00','22:00',null),
 ('keno','06:34','23:54',null),('szybkie_600','06:36','23:52',null)
) v(game_key,first_slot,last_slot,weekdays)
cross join generate_series(0,6) weekday
cross join lateral generate_series(date '2000-01-01'+first_slot::time,date '2000-01-01'+last_slot::time, interval '4 minutes') slot
where weekdays is null or weekday=any(weekdays);

create or replace function public.check_draw_schedule_gaps(p_as_of timestamptz default now())
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
with games as materialized (
  select g.id,g.key,g.name,min(c.valid_from) since from public.draw_games g
  left join public.draw_result_calendar c on c.game_key=g.key
  where g.is_active group by g.id
), bounds as (
  select (p_as_of at time zone 'Europe/Warsaw')::date today
), slots as (
  select g.id,g.since+n as day,c.slot
  from games g cross join bounds b cross join lateral generate_series(0,b.today-g.since) n
  join public.draw_result_calendar c on c.game_key=g.key and c.weekday=extract(dow from g.since+n)
    and g.since+n>=c.valid_from and (c.valid_until is null or g.since+n<=c.valid_until)
  where not exists(select from public.draw_calendar_exceptions e where e.game_key=g.key and e.day=g.since+n and e.slot=c.slot)
  union
  select g.id,e.day,e.slot from games g join public.draw_calendar_exceptions e on e.game_key=g.key where e.expected
), actual as (
  select g.id,date_trunc('minute',r.draw_date at time zone 'Europe/Warsaw') local_time,count(*) draws
  from games g join public.draw_results r on r.game_id=g.id
   and r.draw_date >= (g.since::timestamp at time zone 'Europe/Warsaw') and r.draw_date<=p_as_of
  group by 1,2
), counts as (
  select id,min(local_time)::date first_date,max(local_time)::date last_date,sum(draws) total_draws from actual group by id
), stats as (
  select s.id,count(*) schedule_count,count(*) filter(where draws is null) missing_draws,
    count(distinct day) filter(where draws is null) gap_days,
    to_char(max(day+slot),'YYYY-MM-DD HH24:MI') last_expected,
    to_char(max(day+slot) filter(where draws is null),'YYYY-MM-DD HH24:MI') last_missing
  from slots s left join actual a on a.id=s.id and a.local_time=s.day+s.slot
  where (day+slot) at time zone 'Europe/Warsaw' <= p_as_of
  group by s.id
), report as (
  select g.id game_id,g.name game_name,g.since checked_from,c.first_date,c.last_date,
    coalesce(c.total_draws,0) total_draws,s.schedule_count,s.missing_draws,s.gap_days,s.last_expected,s.last_missing,
    g.key in ('keno','szybkie_600') is_interval
  from games g left join counts c using(id) left join stats s using(id)
)
select coalesce(jsonb_agg(report order by game_name,game_id),'[]') from report;
$$;

create function public.draw_sync_health() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $$
with jobs as (
  select job_type,game_id,status,records_created,records_updated,started_at,finished_at,error_message,created_at,id
  from public.draw_sync_jobs
), latest as (
  select distinct on(job_type) * from jobs order by job_type,created_at desc,id desc
), attempts as (
  select distinct on(job_type,game_id) * from jobs order by job_type,game_id,created_at desc,id desc
), successes as (
  select distinct on(job_type,game_id) * from jobs where status='completed' order by job_type,game_id,finished_at desc nulls last,id desc
)
select jsonb_build_object(
 'games',(select jsonb_build_object('total',count(*),'with_results',count(*) filter(where exists(select from public.draw_results r where r.game_id=g.id))) from public.draw_games g where g.is_active),
 'latest_jobs',coalesce((select jsonb_object_agg(job_type,latest) from latest),'{}'),
 'by_game',coalesce((select jsonb_agg(jsonb_build_object('attempt',a,'success',s)) from attempts a left join successes s
    on a.job_type=s.job_type and a.game_id is not distinct from s.game_id),'[]'),
 'last_updated',(select max(coalesce(finished_at,started_at,created_at)) from jobs)
);
$$;
revoke all on function public.draw_sync_health() from public,anon,authenticated;
grant execute on function public.draw_sync_health() to service_role;
commit;
