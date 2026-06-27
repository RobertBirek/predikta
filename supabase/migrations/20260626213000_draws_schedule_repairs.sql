begin;

alter table public.draw_game_schedules add column if not exists end_time time;
alter table public.draw_game_schedules add column if not exists interval_minutes integer;

delete from public.draw_game_schedules schedules
using public.draw_games games
where schedules.game_id = games.id
  and (
    (games.key = 'ekstra_premia' and schedules.draw_time = '21:30'::time)
    or (games.key = 'kaskada' and schedules.draw_time = '22:00'::time)
    or (games.key = 'keno' and schedules.draw_time in ('14:00'::time, '22:00'::time) and schedules.end_time is null)
    or (games.key = 'szybkie_600' and schedules.draw_time in ('14:00'::time, '22:00'::time) and schedules.end_time is null)
  );

insert into public.draw_game_schedules (game_id, day_of_week, draw_time, end_time, interval_minutes, is_active)
select games.id, schedule.day_of_week, schedule.draw_time, schedule.end_time, schedule.interval_minutes, true
from (
  select *
  from (
    values
      ('lotto_plus', 2, '22:00'::time, null::time, null::integer),
      ('lotto_plus', 4, '22:00'::time, null::time, null::integer),
      ('lotto_plus', 6, '22:00'::time, null::time, null::integer),
      ('ekstra_premia', 0, '22:00'::time, null::time, null::integer),
      ('ekstra_premia', 1, '22:00'::time, null::time, null::integer),
      ('ekstra_premia', 2, '22:00'::time, null::time, null::integer),
      ('ekstra_premia', 3, '22:00'::time, null::time, null::integer),
      ('ekstra_premia', 4, '22:00'::time, null::time, null::integer),
      ('ekstra_premia', 5, '22:00'::time, null::time, null::integer),
      ('ekstra_premia', 6, '22:00'::time, null::time, null::integer),
      ('kaskada', 0, '14:00'::time, null::time, null::integer),
      ('kaskada', 0, '21:40'::time, null::time, null::integer),
      ('kaskada', 1, '14:00'::time, null::time, null::integer),
      ('kaskada', 1, '21:40'::time, null::time, null::integer),
      ('kaskada', 2, '14:00'::time, null::time, null::integer),
      ('kaskada', 2, '21:40'::time, null::time, null::integer),
      ('kaskada', 3, '14:00'::time, null::time, null::integer),
      ('kaskada', 3, '21:40'::time, null::time, null::integer),
      ('kaskada', 4, '14:00'::time, null::time, null::integer),
      ('kaskada', 4, '21:40'::time, null::time, null::integer),
      ('kaskada', 5, '14:00'::time, null::time, null::integer),
      ('kaskada', 5, '21:40'::time, null::time, null::integer),
      ('kaskada', 6, '14:00'::time, null::time, null::integer),
      ('kaskada', 6, '21:40'::time, null::time, null::integer)
  ) as fixed_schedule(game_key, day_of_week, draw_time, end_time, interval_minutes)

  union all

  select 'keno', day_of_week, '06:34'::time, '23:54'::time, 4
  from generate_series(0, 6) as day_of_week

  union all

  select 'szybkie_600', day_of_week, '06:36'::time, '23:52'::time, 4
  from generate_series(0, 6) as day_of_week
) as schedule(game_key, day_of_week, draw_time, end_time, interval_minutes)
join public.draw_games games on games.key = schedule.game_key
where not exists (
  select 1
  from public.draw_game_schedules existing
  where existing.game_id = games.id
    and existing.day_of_week = schedule.day_of_week
    and existing.draw_time = schedule.draw_time
    and existing.end_time is not distinct from schedule.end_time
    and existing.interval_minutes is not distinct from schedule.interval_minutes
);

commit;
