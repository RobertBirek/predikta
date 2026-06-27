begin;

with ranked_schedules as (
  select
    id,
    row_number() over (
      partition by game_id, day_of_week, draw_time, coalesce(end_time, '00:00'::time), coalesce(interval_minutes, -1)
      order by created_at asc, id asc
    ) as rn
  from public.draw_game_schedules
)
delete from public.draw_game_schedules schedules
using ranked_schedules ranked
where schedules.id = ranked.id
  and ranked.rn > 1;

create unique index if not exists idx_draw_game_schedules_unique_slot
  on public.draw_game_schedules (
    game_id,
    day_of_week,
    draw_time,
    coalesce(end_time, '00:00'::time),
    coalesce(interval_minutes, -1)
  );

commit;
