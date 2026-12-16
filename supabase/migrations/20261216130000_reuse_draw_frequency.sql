begin;
set local lock_timeout = '3s';

create or replace function public.compute_draw_statistics(
  p_game_id uuid, p_snapshot_type text default 'frequency'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  game public.draw_games%rowtype;
  first_draw timestamptz;
  last_draw timestamptz;
  draws integer;
  main_freq jsonb;
  special_freq jsonb;
  hot jsonb;
  cold jsonb;
  summary jsonb := '{}'::jsonb;
  snapshot_id uuid := gen_random_uuid();
begin
  select * into game from public.draw_games where id = p_game_id;
  if not found then
    raise exception 'draw_games not found for id: %', p_game_id;
  end if;

  select min(draw_date), max(draw_date), count(*)
    into first_draw, last_draw, draws
    from public.draw_results where game_id = p_game_id;

  if draws > 0 then
    -- Materialize only the small frequency table, never the expanded draws.
    with frequency as materialized (
      select num, count(*) as freq
      from (
        select unnest(main_numbers) as num
        from public.draw_results where game_id = p_game_id
      ) expanded
      group by num
    ), ranked as (
      select num, freq, row_number() over (order by freq desc, num) as pos
      from frequency
    ), least_common as (
      select n.num, coalesce(f.freq, 0) as freq
      from generate_series(game.main_numbers_min, game.main_numbers_max) n(num)
      left join frequency f using (num)
      order by coalesce(f.freq, 0), n.num
      limit 5
    )
    select jsonb_agg(jsonb_build_object('number',num,'count',freq) order by pos),
           jsonb_agg(jsonb_build_object('number',num,'count',freq) order by pos)
             filter (where pos <= 5),
           (select jsonb_agg(jsonb_build_object('number',num,'count',freq)
                              order by freq, num) from least_common)
      into main_freq, hot, cold
      from ranked;

    if game.special_numbers_count > 0 then
      select jsonb_agg(jsonb_build_object('number',num,'count',freq)
                       order by freq desc, num)
        into special_freq
        from (
          select num, count(*) as freq from (
            select unnest(special_numbers) as num
            from public.draw_results where game_id = p_game_id
              and array_length(special_numbers, 1) > 0
          ) expanded group by num
        ) counts;
    end if;
    summary := jsonb_build_object(
      'game_name', game.name,
      'main_range', format('%s-%s', game.main_numbers_min, game.main_numbers_max),
      'main_count', game.main_numbers_count,
      'special_count', game.special_numbers_count
    );
  end if;

  insert into public.draw_stats_snapshots (
    id, game_id, snapshot_type, date_from, date_to, total_draws,
    frequency_main, frequency_special, hot_numbers, cold_numbers, summary_json, computed_at
  ) values (
    snapshot_id, p_game_id, p_snapshot_type, first_draw, last_draw, draws,
    coalesce(main_freq, '[]'::jsonb), coalesce(special_freq, '[]'::jsonb),
    coalesce(hot, '[]'::jsonb), coalesce(cold, '[]'::jsonb), summary, now()
  );
  return snapshot_id;
end;
$$;
commit;
