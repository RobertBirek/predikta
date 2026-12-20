begin;
set local plpgsql.check_asserts=on;
do $$
declare game uuid := (select id from public.draw_games where key='lotto');
  snap public.draw_stats_snapshots;
  sid uuid;
begin
  delete from public.draw_results where game_id=game;
  insert into public.draw_results(game_id,draw_system_id,draw_date,main_numbers,dedupe_key)
  select game,i,date '2026-02-01'+i,array[i,10,11,12,13,14],'qual-'||i from generate_series(1,4) i;
  insert into public.draw_result_reviews(result_id,reason)
    select id,case draw_system_id when 2 then 'tiers' when 3 then 'identity' else 'historical' end
    from public.draw_results where game_id=game and draw_system_id>1;
  sid:=public.compute_draw_statistics(game);
  select * into strict snap from public.draw_stats_snapshots where id=sid;
  assert snap.total_draws=2 and snap.date_to='2026-02-03' and snap.frequency_main @> '[{"number":10,"count":2}]';
  assert public.compute_draw_gaps(game) @> '{"2":{"gaps_ago":0},"1":{"gaps_ago":1},"4":{"count":0}}';
  update public.draw_result_reviews set reason='tiers' where result_id=(select id from public.draw_results where dedupe_key='qual-3');
  assert (select total_draws=3 from public.draw_stats_snapshots where game_id=game order by computed_at desc limit 1);
  update public.draw_result_reviews set reason='historical' where result_id=(select id from public.draw_results where dedupe_key='qual-2');
  assert (select total_draws=2 from public.draw_stats_snapshots where game_id=game order by computed_at desc limit 1);
  update public.draw_results set main_numbers='{5,10,11,12,13,14}' where dedupe_key='qual-2';
  sid:=public.compute_draw_statistics(game);
  assert (select total_draws=2 and not frequency_main @> '[{"number":5}]' from public.draw_stats_snapshots where id=sid);
  delete from public.draw_result_reviews where result_id=(select id from public.draw_results where dedupe_key='qual-2');
  assert (select total_draws=3 and frequency_main @> '[{"number":5,"count":1}]'
     from public.draw_stats_snapshots where game_id=game order by computed_at desc limit 1);
  assert (select count(*)=4 from public.draw_results where game_id=game);
end $$;
rollback;
