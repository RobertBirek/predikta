-- Atomic also when the migration runner invokes psql without -1.
do $migration$
begin
  perform set_config('lock_timeout', '3s', true);
  -- NULL total means uninitialized. Do not scan historical data under DDL locks.
  create table if not exists public.draw_frequency_state (
    game_id uuid primary key references public.draw_games(id) on delete cascade,
    total_draws bigint check (total_draws >= 0),
    counts jsonb not null default '[]'
  );
  alter table public.draw_frequency_state enable row level security;
  revoke all on public.draw_frequency_state from public, anon, authenticated, service_role;

  create or replace function public.track_draw_frequency()
  returns trigger language plpgsql security definer
  set search_path = pg_catalog, pg_temp
  as $trigger$
  declare
    changes text;
    batch record;
    current_total bigint;
    previous_counts jsonb;
    next_counts jsonb;
  begin
    if tg_op = 'TRUNCATE' then
      delete from public.draw_frequency_state;
      return null;
    end if;

    -- Only fixed transition-table names, never user input. An upsert can fire
    -- both triggers with disjoint sets of rows (including an empty set).
    changes := case tg_op
      when 'DELETE' then 'select game_id, main_numbers, special_numbers, -1 as delta from removed_draws'
      when 'INSERT' then 'select game_id, main_numbers, special_numbers, 1 as delta from added_draws'
      when 'UPDATE' then 'select game_id, main_numbers, special_numbers, -1 as delta from removed_draws
                          union all
                          select game_id, main_numbers, special_numbers, 1 as delta from added_draws'
    end;
    for batch in execute
      'select game_id, sum(delta) as delta, count(*) > 4096 as bulk
       from (' || changes || ') d group by game_id order by game_id'
    loop
      -- Serialize with the first build even if the state row did not exist.
      -- Large imports invalidate once per game rather than expanding every array.
      insert into public.draw_frequency_state as s(game_id) values (batch.game_id)
      on conflict (game_id) do update
        set total_draws = case when not batch.bulk then s.total_draws + batch.delta end
      returning total_draws, counts into current_total, previous_counts;
      if current_total is null then continue; end if;

      execute '
        with changed as materialized (
          select * from (' || changes || ') d where game_id = $1
        ), combined as (
          select * from jsonb_to_recordset($2) as c(special boolean, num integer, freq bigint)
          union all
          select false, unnest(main_numbers), delta from changed
          union all
          select true, unnest(special_numbers), delta from changed
        )
        select coalesce(jsonb_agg(t), ''[]''::jsonb) from (
          select special, num, sum(freq)::bigint as freq
          from combined group by special, num having sum(freq) <> 0
        ) t'
      into next_counts using batch.game_id, previous_counts;
      update public.draw_frequency_state set counts = next_counts where game_id = batch.game_id;
    end loop;
    return null;
  end;
  $trigger$;
  revoke all on function public.track_draw_frequency() from public, anon, authenticated, service_role;

  create or replace trigger draw_frequency_insert after insert on public.draw_results
    referencing new table as added_draws for each statement execute function public.track_draw_frequency();
  create or replace trigger draw_frequency_delete after delete on public.draw_results
    referencing old table as removed_draws for each statement execute function public.track_draw_frequency();
  create or replace trigger draw_frequency_update after update on public.draw_results
    referencing old table as removed_draws new table as added_draws
    for each statement execute function public.track_draw_frequency();
  create or replace trigger draw_frequency_truncate after truncate on public.draw_results
    for each statement execute function public.track_draw_frequency();

  -- The RPC writes snapshots; callers go through the permission-checked API.
  create or replace function public.compute_draw_statistics(
    p_game_id uuid, p_snapshot_type text default 'frequency'
  )
  returns uuid language plpgsql security definer
  set search_path = pg_catalog, pg_temp
  as $rpc$
  declare
    game public.draw_games%rowtype;
    first_draw timestamptz;
    last_draw timestamptz;
    draws integer;
    cached jsonb;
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

    -- Same lock order as TRUNCATE. Writers cannot commit a change to this
    -- game's history between reading counts and the two indexed date probes.
    lock table public.draw_results in access share mode;
    insert into public.draw_frequency_state(game_id) values (p_game_id) on conflict do nothing;
    select total_draws, counts into strict draws, cached
      from public.draw_frequency_state where game_id = p_game_id for no key update;
    if draws is null then
      select count(*) into draws from public.draw_results where game_id = p_game_id;
      select coalesce(jsonb_agg(t), '[]'::jsonb) into cached from (
        select special, num, count(*) as freq from (
          select false as special, unnest(main_numbers) as num
            from public.draw_results where game_id = p_game_id
          union all
          select true, unnest(special_numbers) from public.draw_results
            where game_id = p_game_id and array_length(special_numbers, 1) > 0
        ) expanded group by special, num
      ) t;
      update public.draw_frequency_state set total_draws = draws, counts = cached
        where game_id = p_game_id;
    end if;

    if draws > 0 then
      select min(draw_date), max(draw_date) into first_draw, last_draw
        from public.draw_results where game_id = p_game_id;
      with frequencies as materialized (
        select * from jsonb_to_recordset(cached) as c(special boolean, num integer, freq bigint)
      ), ranked as (
        select num, freq, row_number() over (order by freq desc, num) as pos
          from frequencies where not special
      ), least_common as (
        select n.num, coalesce(f.freq, 0) as freq
        from generate_series(game.main_numbers_min, game.main_numbers_max) n(num)
        left join ranked f using (num)
        order by coalesce(f.freq, 0), n.num limit 5
      )
      select jsonb_agg(jsonb_build_object('number',num,'count',freq) order by pos),
             jsonb_agg(jsonb_build_object('number',num,'count',freq) order by pos) filter (where pos <= 5),
             (select jsonb_agg(jsonb_build_object('number',num,'count',freq)
                               order by freq, num) from least_common),
             (select jsonb_agg(jsonb_build_object('number',num,'count',freq)
                               order by freq desc, num) from frequencies
                where special and game.special_numbers_count > 0)
      into main_freq, hot, cold, special_freq from ranked;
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
  $rpc$;
  revoke execute on function public.compute_draw_statistics(uuid,text) from public, anon, authenticated;
  grant execute on function public.compute_draw_statistics(uuid,text) to service_role;
end;
$migration$;
