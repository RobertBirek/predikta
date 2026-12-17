-- Empty disposable PostgreSQL only: bash scripts/test-postgres.sh
begin;
create role anon;
create role authenticated;
create role service_role;
create table public.draw_games(id int primary key, name text, is_active boolean);
create table public.draw_results(game_id int, draw_date timestamptz);
create table public.draw_game_schedules(
  game_id int, day_of_week int, draw_time time, end_time time, interval_minutes int, is_active boolean
);
set timezone = 'America/New_York';
insert into public.draw_games values
  (1,'Daily',true),(2,'Interval',true),(3,'Empty',true),(4,'Unknown',true),(5,'Disabled',false);
insert into public.draw_game_schedules
select 1, dow, t, null, null, true from generate_series(0,6) dow, unnest(array[time '14:00',time '22:00']) t;
insert into public.draw_game_schedules values
  (1,0,'15:00',null,null,false),(2,0,'06:34','06:46',4,true),(3,0,'10:00',null,null,true);
-- 601 days spanning both DST changes, with two missing evenings and an extra result.
insert into public.draw_results
select 1, (date '2026-03-29' - n + t) at time zone 'Europe/Warsaw'
from generate_series(0,600) n, unnest(array[time '14:00',time '22:00']) t
where not (n in (0,10) and t = '22:00');
insert into public.draw_results values
  (1,'2026-03-29 12:00:30Z'),(1,'2026-03-30 12:00Z'),
  (2,'2026-03-29 04:34Z'),(2,'2026-03-29 04:42Z'),(4,'2026-03-28 23:30Z');

\ir ../../../supabase/migrations/20261216140000_check_draw_schedule_gaps.sql
do $$
declare
  report jsonb := public.check_draw_schedule_gaps('2026-03-29 20:00Z');
  earlier jsonb := public.check_draw_schedule_gaps('2026-03-29 19:59Z');
begin
  assert jsonb_array_length(report) = 4;
  assert report @> '[{"game_id":1,"total_draws":1201,"schedule_count":1202,"gap_days":2,
    "missing_draws":2,"last_missing":"2026-03-29 22:00","last_expected":"2026-03-29 22:00"}]', report::text;
  assert earlier @> '[{"game_id":1,"missing_draws":1,"last_missing":"2026-03-19 22:00"}]';
  assert report @> '[{"game_id":2,"schedule_count":4,"missing_draws":2,"gap_days":1,
    "last_missing":"2026-03-29 06:46","is_interval":true}]';
  assert report @> '[{"game_id":3,"missing_draws":null,"first_date":null}]';
  assert report @> '[{"game_id":4,"missing_draws":null,"first_date":"2026-03-29"}]';
  assert not has_function_privilege('authenticated','public.check_draw_schedule_gaps(timestamptz)','execute');
  assert not has_function_privilege('anon','public.check_draw_schedule_gaps(timestamptz)','execute');
  assert has_function_privilege('service_role','public.check_draw_schedule_gaps(timestamptz)','execute');
end $$;
rollback;
