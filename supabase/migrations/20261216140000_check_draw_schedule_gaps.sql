-- One scalar report, independent of PostgREST's row cap. Schedules are not
-- versioned: differences from today's timetable are candidates, not proof.
create or replace function public.check_draw_schedule_gaps(p_as_of timestamptz default now())
returns jsonb
language sql stable security invoker
set search_path = pg_catalog
as $$
with daily as materialized (
  -- Keep one 1440-bit presence map per local day even for interval games.
  -- Multiple records in a minute cannot compensate for a different slot.
  select game_id, local_draw::date as day, count(*) as draws,
         bit_or(set_bit(0::bit(1440), floor(extract(epoch from local_draw::time) / 60)::int, 1)) as minutes
  from (
    select game_id, draw_date at time zone 'Europe/Warsaw' as local_draw
    from public.draw_results where draw_date <= p_as_of
  ) r
  group by game_id, local_draw::date
), history as (
  select game_id, min(day) as first_date, max(day) as last_date, sum(draws) as total_draws
  from daily group by game_id
), weekly as (
  -- Expand intervals once per weekday, including end_time when aligned.
  select game_id, day_of_week, floor(extract(epoch from slot::time) / 60)::int as minute_of_day,
         bool_or(interval_minutes is not null) as is_interval
  from public.draw_game_schedules s
  cross join lateral generate_series(
    date '2000-01-01' + draw_time, date '2000-01-01' + coalesce(end_time, draw_time),
    make_interval(mins => coalesce(interval_minutes, 1))
  ) slot
  where s.is_active
  group by 1, 2, 3
), calendar as (
  select h.game_id, h.first_date + n as day
  from history h
  cross join lateral generate_series(0, (p_as_of at time zone 'Europe/Warsaw')::date - h.first_date) n
), compared as (
  select c.game_id, c.day, w.is_interval,
         c.day + make_interval(mins => w.minute_of_day) as slot,
         get_bit(d.minutes, w.minute_of_day) is distinct from 1 as missing
  from calendar c
  left join daily d using (game_id, day)
  join weekly w on w.game_id = c.game_id and w.day_of_week = extract(dow from c.day)::int
  where c.day + make_interval(mins => w.minute_of_day) <= p_as_of at time zone 'Europe/Warsaw'
), stats as (
  select game_id, bool_or(is_interval) as is_interval, count(*) as schedule_count,
         count(*) filter (where missing) as missing_draws,
         count(distinct day) filter (where missing) as gap_days,
         to_char(max(slot), 'YYYY-MM-DD HH24:MI') as last_expected,
         to_char(max(slot) filter (where missing), 'YYYY-MM-DD HH24:MI') as last_missing
  from compared group by game_id
), report as (
  select g.id as game_id, g.name as game_name, h.first_date, h.last_date, coalesce(h.total_draws, 0) as total_draws,
         s.schedule_count, s.gap_days, s.missing_draws, s.last_expected, s.last_missing, s.is_interval
  from public.draw_games g
  left join history h on h.game_id = g.id
  left join stats s on s.game_id = g.id
  where g.is_active
)
select coalesce(jsonb_agg(report order by game_name, game_id), '[]'::jsonb) from report;
$$;

revoke all on function public.check_draw_schedule_gaps(timestamptz) from public, anon, authenticated;
grant execute on function public.check_draw_schedule_gaps(timestamptz) to service_role;
