begin;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'draw_game_schedules_interval_pair_check'
  ) then
    alter table public.draw_game_schedules
      add constraint draw_game_schedules_interval_pair_check
      check (
        (end_time is null and interval_minutes is null)
        or (end_time is not null and interval_minutes is not null)
      );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'draw_game_schedules_interval_positive_check'
  ) then
    alter table public.draw_game_schedules
      add constraint draw_game_schedules_interval_positive_check
      check (interval_minutes is null or interval_minutes > 0);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'draw_game_schedules_interval_end_after_start_check'
  ) then
    alter table public.draw_game_schedules
      add constraint draw_game_schedules_interval_end_after_start_check
      check (end_time is null or end_time >= draw_time);
  end if;
end
$$;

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
