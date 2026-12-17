-- Disposable, empty PostgreSQL only. The optional benchmark uses the same fixture.
begin;
create role anon;
create role authenticated;
create role service_role;
create table public.draw_games(
  id uuid primary key, name text, main_numbers_count integer,
  main_numbers_min integer, main_numbers_max integer, special_numbers_count integer
);
create table public.draw_results(
  game_id uuid not null references public.draw_games, draw_system_id bigint,
  draw_date timestamptz not null, main_numbers integer[] not null,
  special_numbers integer[] not null default '{}', primary key(game_id, draw_system_id)
);
create index on public.draw_results(game_id, draw_date desc);
create table public.draw_stats_snapshots(
  id uuid primary key, game_id uuid references public.draw_games, snapshot_type text,
  date_from timestamptz, date_to timestamptz, total_draws int, frequency_main jsonb,
  frequency_special jsonb, hot_numbers jsonb, cold_numbers jsonb, summary_json jsonb,
  computed_at timestamptz
);
insert into public.draw_games values
  ('00000000-0000-0000-0000-000000000001','A',3,1,7,1),
  ('00000000-0000-0000-0000-000000000002','B',3,1,7,0);
-- End benchmark fixture.
-- Simulate an installation with default PUBLIC execute and Supabase grants.
create function public.compute_draw_statistics(p_game_id uuid, p_snapshot_type text default 'frequency')
returns uuid language sql as 'select null::uuid';
grant execute on function public.compute_draw_statistics(uuid,text) to anon, authenticated;
insert into public.draw_results values
  ('00000000-0000-0000-0000-000000000001',1,'2026-01-02','{1,2,3}','{2}');
\ir ../../../supabase/migrations/20261216160000_incremental_draw_frequency.sql

do $$
declare
  a uuid := '00000000-0000-0000-0000-000000000001';
  b uuid := '00000000-0000-0000-0000-000000000002';
  sid uuid;
  s public.draw_stats_snapshots;
begin
  assert not has_function_privilege('authenticated','public.compute_draw_statistics(uuid,text)','execute');
  assert not has_function_privilege('anon','public.compute_draw_statistics(uuid,text)','execute');
  assert has_function_privilege('service_role','public.compute_draw_statistics(uuid,text)','execute');
  assert to_regclass('public.draw_frequency_state') is not null, 'no incremental state';
  assert not has_table_privilege('authenticated','public.draw_frequency_state','select');
  assert not has_table_privilege('anon','public.draw_frequency_state','update');
  sid := public.compute_draw_statistics(a);
  assert (select total_draws = 1 from public.draw_frequency_state where game_id = a);
  insert into public.draw_results values
    (a,2,'2026-01-01','{1,4,5}','{1}'),(a,3,'2026-01-03','{2,4,6}','{2}'),
    (b,1,'2026-01-03','{2,4,6}','{2}');
  assert (select total_draws = 3 from public.draw_frequency_state where game_id = a);
  sid := public.compute_draw_statistics(a);
  select * into strict s from public.draw_stats_snapshots where id = sid;
  assert s.snapshot_type = 'frequency' and s.total_draws = 3;
  assert s.date_from = '2026-01-01' and s.date_to = '2026-01-03';
  assert s.frequency_main = '[{"number":1,"count":2},{"number":2,"count":2},{"number":4,"count":2},
    {"number":3,"count":1},{"number":5,"count":1},{"number":6,"count":1}]';
  assert s.hot_numbers = s.frequency_main - 5;
  assert s.cold_numbers = '[{"number":7,"count":0},{"number":3,"count":1},{"number":5,"count":1},
    {"number":6,"count":1},{"number":1,"count":2}]';
  assert s.frequency_special = '[{"number":2,"count":2},{"number":1,"count":1}]';
  assert s.summary_json = '{"game_name":"A","main_range":"1-7","main_count":3,"special_count":1}';
  perform public.compute_draw_statistics(b);
  insert into public.draw_results values (a,1,'2026-01-02','{1,1,7}','{}')
    on conflict (game_id, draw_system_id) do update
    set main_numbers = excluded.main_numbers, special_numbers = excluded.special_numbers;
  update public.draw_results set game_id = b where game_id = a and draw_system_id = 2;
  delete from public.draw_results where game_id = a and draw_system_id = 3;
  sid := public.compute_draw_statistics(a,'custom');
  select * into strict s from public.draw_stats_snapshots where id = sid;
  assert s.total_draws = 1 and s.snapshot_type = 'custom' and s.date_from = s.date_to;
  assert s.frequency_main = '[{"number":1,"count":2},{"number":7,"count":1}]';
  assert s.frequency_special = '[]';
  sid := public.compute_draw_statistics(b);
  select * into strict s from public.draw_stats_snapshots where id = sid;
  assert s.total_draws = 2 and s.frequency_special = '[]';
  assert s.frequency_main -> 0 = '{"number":4,"count":2}'::jsonb;
  insert into public.draw_results
    select a, n, now(), '{1,2,3}', '{}' from generate_series(10,10009) n;
  assert (select total_draws is null from public.draw_frequency_state where game_id = a);
  sid := public.compute_draw_statistics(a);
  select * into strict s from public.draw_stats_snapshots where id = sid;
  assert s.total_draws = 10001 and s.frequency_main -> 0 = '{"number":1,"count":10002}'::jsonb;
  truncate public.draw_results;
  sid := public.compute_draw_statistics(a);
  select * into strict s from public.draw_stats_snapshots where id = sid;
  assert s.total_draws = 0 and s.date_from is null and s.date_to is null;
  assert s.frequency_main = '[]' and s.hot_numbers = '[]' and s.cold_numbers = '[]' and s.summary_json = '{}';
end $$;
rollback;
