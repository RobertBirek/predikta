-- Statistics computation for draws domain
-- Computes frequency, hot/cold numbers from draw_results and writes to draw_stats_snapshots

begin;

create or replace function public.compute_draw_statistics(
  p_game_id uuid,
  p_snapshot_type text default 'frequency'
)
returns uuid
language plpgsql
security definer
as $$
declare
  v_game record;
  v_total_draws integer;
  v_frequency_main jsonb;
  v_frequency_special jsonb;
  v_hot_numbers jsonb;
  v_cold_numbers jsonb;
  v_date_from timestamptz;
  v_date_to timestamptz;
  v_snapshot_id uuid;
  v_max_range integer;
  v_min_val integer;
  v_max_val integer;
begin
  -- 1. Load game definition
  select * into v_game
  from public.draw_games
  where id = p_game_id;

  if not found then
    raise exception 'draw_games not found for id: %', p_game_id;
  end if;

  -- 2. Get date range and total draws
  select min(draw_date), max(draw_date), count(*)
  into v_date_from, v_date_to, v_total_draws
  from public.draw_results
  where game_id = p_game_id;

  if v_total_draws = 0 then
    -- No results yet — insert empty snapshot
    v_snapshot_id := gen_random_uuid();
    insert into public.draw_stats_snapshots (
      id, game_id, snapshot_type, date_from, date_to,
      total_draws, frequency_main, frequency_special,
      hot_numbers, cold_numbers, summary_json, computed_at
    ) values (
      v_snapshot_id, p_game_id, p_snapshot_type, null, null,
      0, '[]'::jsonb, '[]'::jsonb,
      '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, now()
    );
    return v_snapshot_id;
  end if;

  -- 3. Compute main numbers frequency
  with unnested as (
    select unnest(main_numbers) as num
    from public.draw_results
    where game_id = p_game_id
  ),
  counted as (
    select num, count(*) as freq
    from unnested
    group by num
    order by freq desc, num asc
  )
  select jsonb_agg(jsonb_build_object('number', num, 'count', freq))
  into v_frequency_main
  from counted;

  -- 4. Compute special numbers frequency (if the game has special numbers)
  if v_game.special_numbers_count > 0 then
    with unnested_special as (
      select unnest(special_numbers) as num
      from public.draw_results
      where game_id = p_game_id
        and special_numbers is not null
        and array_length(special_numbers, 1) > 0
    ),
    counted_special as (
      select num, count(*) as freq
      from unnested_special
      group by num
      order by freq desc, num asc
    )
    select jsonb_agg(jsonb_build_object('number', num, 'count', freq))
    into v_frequency_special
    from counted_special;
  else
    v_frequency_special := '[]'::jsonb;
  end if;

  -- 5. Hot numbers — top 5 most frequent main numbers
  with unnested as (
    select unnest(main_numbers) as num
    from public.draw_results
    where game_id = p_game_id
  ),
  counted as (
    select num, count(*) as freq
    from unnested
    group by num
    order by freq desc, num asc
    limit 5
  )
  select jsonb_agg(jsonb_build_object('number', num, 'count', freq))
  into v_hot_numbers
  from counted;

  -- 6. Cold numbers — bottom 5 least frequent from the full range
  -- First, compute all numbers in range and their frequencies
  v_min_val := v_game.main_numbers_min;
  v_max_val := v_game.main_numbers_max;

  with range_nums as (
    select generate_series(v_min_val, v_max_val) as num
  ),
  actual_freq as (
    select unnest(main_numbers) as num
    from public.draw_results
    where game_id = p_game_id
  ),
  freq_count as (
    select n.num, count(a.num) as freq
    from range_nums n
    left join actual_freq a on a.num = n.num
    group by n.num
    order by count(a.num) asc, n.num asc
    limit 5
  )
  select jsonb_agg(jsonb_build_object('number', num, 'count', freq))
  into v_cold_numbers
  from freq_count;

  -- 7. Write snapshot
  v_snapshot_id := gen_random_uuid();

  insert into public.draw_stats_snapshots (
    id, game_id, snapshot_type,
    date_from, date_to,
    total_draws,
    frequency_main, frequency_special,
    hot_numbers, cold_numbers,
    summary_json, computed_at
  ) values (
    v_snapshot_id, p_game_id, p_snapshot_type,
    v_date_from, v_date_to,
    v_total_draws,
    coalesce(v_frequency_main, '[]'::jsonb),
    coalesce(v_frequency_special, '[]'::jsonb),
    coalesce(v_hot_numbers, '[]'::jsonb),
    coalesce(v_cold_numbers, '[]'::jsonb),
    jsonb_build_object(
      'game_name', v_game.name,
      'main_range', format('%s-%s', v_game.main_numbers_min, v_game.main_numbers_max),
      'main_count', v_game.main_numbers_count,
      'special_count', v_game.special_numbers_count
    ),
    now()
  );

  return v_snapshot_id;
end;
$$;

-- Helper: compute statistics for all active games at once
create or replace function public.compute_all_draw_statistics()
returns setof uuid
language sql
security definer
as $$
  select public.compute_draw_statistics(id, 'frequency')
  from public.draw_games
  where is_active = true
  order by ui_order, name;
$$;

commit;
