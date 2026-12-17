#!/usr/bin/env bash
# Synthetic, local PostgreSQL only. No host ports, data directories or credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
image="$(docker image inspect --format '{{.Id}}' postgres:16-alpine)"
docker run --rm -i --pull=never --network none --user postgres \
  --tmpfs /tmp:size=1536m,mode=1777 \
  -v "$PWD/src/test/sql:/repo/src/test/sql:ro" \
  -v "$PWD/supabase/migrations:/repo/supabase/migrations:ro" \
  --entrypoint sh "$image" -es <<'SH'
export PGDATA=/tmp/pgdata PGHOST=/tmp
initdb -A trust --locale=C >/dev/null
pg_ctl -o "-c listen_addresses= -k /tmp" -w start >/dev/null
cd /repo/supabase/migrations
sed '/^-- End benchmark fixture/,$d' /repo/src/test/sql/statistics.sql >/tmp/schema.sql
psql -Xq -v ON_ERROR_STOP=1 <<'SQL'
\i /tmp/schema.sql
commit;
\i 20261216130000_reuse_draw_frequency.sql
alter function public.compute_draw_statistics(uuid,text) rename to baseline_statistics;
update public.draw_games set main_numbers_count = 20, main_numbers_max = 70, special_numbers_count = 0;
set jit = off;
set max_parallel_workers_per_gather = 0;
\set game '00000000-0000-0000-0000-000000000001'
prepare load_results as insert into public.draw_results
  select :'game', n, '2020-01-01'::timestamptz + n * interval '4 minutes',
    array(select 1+(n+i)%70 from generate_series(1,20) i), '{}'
  from generate_series(1,675000) n;
\timing on
\echo Import without trigger
execute load_results;
truncate public.draw_results;
\timing off
\i 20261216160000_incremental_draw_frequency.sql
\timing on
\echo Import with trigger
execute load_results;
\timing off
analyze public.draw_results;
\echo Cold build
explain (analyze, buffers) select public.compute_draw_statistics(:'game');
\echo Baseline, then incremental, with one new draw before each comparison
prepare add_result(bigint) as insert into public.draw_results
  select :'game', $1, '2020-01-01'::timestamptz + $1 * interval '4 minutes',
    array(select 1+($1+i)%70 from generate_series(1,20) i), '{}';
select format('explain (analyze, buffers) execute add_result(%s);
  explain (analyze, buffers) select public.baseline_statistics(%L, ''baseline'');
  explain (analyze, buffers) select public.compute_draw_statistics(%L);', n, :'game', :'game')
from generate_series(675001,675003) n \gexec
create function assert_equivalent() returns void language plpgsql as $$
declare
  g uuid := '00000000-0000-0000-0000-000000000001';
  a uuid := public.baseline_statistics(g);
  b uuid := public.compute_draw_statistics(g);
begin
  assert (select to_jsonb(s) - 'id' from public.draw_stats_snapshots s where id = a)
       = (select to_jsonb(s) - 'id' from public.draw_stats_snapshots s where id = b);
end $$;
select assert_equivalent();
SQL
# Race the first lazy build against inserts, corrections, deletes and other snapshots.
psql -Xq -v ON_ERROR_STOP=1 -c 'truncate public.draw_frequency_state'
cat >/tmp/work.sql <<'SQL'
\set n random(1, 2000)
begin;
insert into public.draw_results values
  ('00000000-0000-0000-0000-000000000001', :n, now(), array[:n % 70 + 1], '{3}')
  on conflict (game_id,draw_system_id) do update set main_numbers = excluded.main_numbers,
    special_numbers = excluded.special_numbers, draw_date = excluded.draw_date;
select public.compute_draw_statistics('00000000-0000-0000-0000-000000000001');
commit;
delete from public.draw_results where draw_system_id = :n and game_id = '00000000-0000-0000-0000-000000000001';
SQL
pgbench -n -c 4 -t 25 -f /tmp/work.sql postgres
psql -Xq -v ON_ERROR_STOP=1 -c 'select assert_equivalent()'
SH
