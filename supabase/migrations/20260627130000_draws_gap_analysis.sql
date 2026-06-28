-- Gap Analysis: gdy liczba ostatnio się pojawiła
-- compute_draw_gaps(p_game_id) returns jsonb of { number: { last_seen, status } }
-- status: 'never' (never appeared), 'hot' (last 3 draws), 'normal', 'cold'

create or replace function public.compute_draw_gaps(p_game_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_result jsonb;
  v_min int;
  v_max int;
begin
  select main_numbers_min, main_numbers_max into v_min, v_max
  from public.draw_games where id = p_game_id;
  if v_min is null then return '{}'::jsonb; end if;

  with ranked as (
    select id, main_numbers,
      row_number() over (order by draw_date desc) as rn
    from public.draw_results
    where game_id = p_game_id
  ),
  last_seen as (
    select n, min(rn) as gaps_ago
    from ranked, lateral unnest(main_numbers) as n
    group by n
  ),
  freq as (
    select unnest(main_numbers) as n, count(*) as cnt
    from public.draw_results
    where game_id = p_game_id
    group by n
  )
  select jsonb_object_agg(
    gs.n::text,
    jsonb_build_object(
      'gaps_ago', coalesce(ls.gaps_ago, -1),
      'count', coalesce(f.cnt, 0),
      'status', case
        when ls.gaps_ago is null then 'never'
        when ls.gaps_ago <= 3 then 'hot'
        when ls.gaps_ago <= 15 then 'normal'
        else 'cold'
      end
    )
  ) into v_result
  from generate_series(v_min, v_max) gs(n)
  left join last_seen ls on ls.n = gs.n
  left join freq f on f.n = gs.n;

  return v_result;
end;
$$;
