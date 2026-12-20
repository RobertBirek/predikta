#!/usr/bin/env bash
# Disposable Supabase integration test. No Compose, host credentials or published ports.
set -euo pipefail
cd "$(dirname "$0")/.."
prefix="predikta-migrations-$(openssl rand -hex 12)"
password=$(openssl rand -hex 24)
jwt=$(openssl rand -hex 32)
ids=()
network=
cleanup() {
  local rc=$?
  if ((${#ids[@]})); then
    docker rm -fv "${ids[@]}" >/dev/null || rc=1
  fi
  if [[ -n "$network" ]]; then
    docker network rm "$network" >/dev/null || rc=1
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
network=$(docker network create --internal "$prefix")
start() {
  local name=$1 id
  shift
  id=$(docker create --pull=never --network "$network" --name "$prefix-$name" "$@")
  ids+=("$id")
  docker start "$id" >/dev/null
}
ready() {
  local id=$1
  shift
  for ((i=0;i<60;i++)); do
    if docker exec "$id" "$@" >/dev/null 2>&1; then return; fi
    [[ $(docker inspect -f '{{.State.Running}}' "$id") == true ]] || break
    sleep 1
  done
  docker logs --tail 20 "$id" 2>&1 | sed "s/$password/[redacted]/g;s/$jwt/[redacted]/g" >&2
  return 1
}

init=/docker-entrypoint-initdb.d
mounts=()
for file in migrations/99-realtime init-scripts/98-webhooks init-scripts/99-roles \
  init-scripts/99-jwt migrations/97-_supabase migrations/99-logs; do
  mounts+=(--mount "type=bind,src=$PWD/deploy/supabase/db/${file##*-}.sql,dst=$init/$file.sql,readonly")
done
start db --network-alias db --mount "type=bind,src=$PWD/deploy/scripts/lib/migration-sql.sh,dst=/migration-sql.sh,readonly" --tmpfs /var/lib/postgresql/data:size=512m \
  "${mounts[@]}" --mount "type=bind,src=$PWD/supabase/migrations,dst=/migrations,readonly" \
  -e POSTGRES_USER=supabase_admin -e POSTGRES_DB=postgres -e POSTGRES_PASSWORD="$password" \
  -e PGPASSWORD="$password" -e JWT_SECRET="$jwt" -e JWT_EXP=3600 \
  supabase/postgres:15.8.1.085 postgres -c config_file=/etc/postgresql/postgresql.conf \
  -c cron.launch_active_jobs=off
db=${ids[0]}
ready "$db" pg_isready -h 127.0.0.1 -U postgres
start auth -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e GOTRUE_DB_DRIVER=postgres \
  -e API_EXTERNAL_URL=http://localhost:9999 -e GOTRUE_SITE_URL=http://localhost \
  -e GOTRUE_JWT_SECRET="$jwt" \
  -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:$password@db:5432/postgres?sslmode=disable" \
  supabase/gotrue:v2.186.0
start storage --tmpfs /var/lib/storage:size=32m -e ANON_KEY=synthetic -e SERVICE_KEY=synthetic \
  -e POSTGREST_URL=http://localhost:3000 -e AUTH_JWT_SECRET="$jwt" \
  -e DATABASE_URL="postgres://supabase_storage_admin:$password@db:5432/postgres?sslmode=disable" \
  -e STORAGE_PUBLIC_URL=http://localhost -e FILE_SIZE_LIMIT=52428800 -e STORAGE_BACKEND=file \
  -e FILE_STORAGE_BACKEND_PATH=/var/lib/storage -e TENANT_ID=stub -e REGION=local \
  supabase/storage-api:v1.48.26
ready "${ids[1]}" wget -qO- http://127.0.0.1:9999/health
ready "${ids[2]}" wget -qO- http://127.0.0.1:5000/status

# Same role, file order, independent sessions and version tracking as apply-migrations.sh.
docker exec -i "$db" bash -seu <<'BASH'
set -o pipefail
export LC_ALL=C PGOPTIONS="-c client_min_messages=warning"
sql() { psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
sql <<'SQL'
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key, sha256 text, inserted_at timestamptz not null default now()
);
SQL
for f in /migrations/*.sql; do
  version=${f##*/}
  bash /migration-sql.sh "$f" | sql >/dev/null
  if [[ $version == 20261216130000_reuse_draw_frequency.sql ]]; then
    sql <<'SQL'
insert into public.draw_results(game_id,draw_system_id,draw_date,main_numbers,dedupe_key,raw_payload)
select id,900000001,'2026-01-01','{1,2,3}','test-legacy',
       '{"imported_by":"test","file":"test.csv","keep":1}'::jsonb
from public.draw_games where is_active order by id limit 1;
do $$
declare
  game uuid := (select game_id from public.draw_results where dedupe_key='test-legacy');
  sid uuid := public.compute_draw_statistics(game);
begin
  assert (select total_draws=(select count(*) from public.draw_results where game_id=game)
          and jsonb_array_length(frequency_main)>0 from public.draw_stats_snapshots where id=sid);
end $$;
SQL
  fi
done
# Błąd tuż przed wpisem wersji musi wycofać DDL.
printf 'begin;\ncreate table public.rollback_probe(id int);\nselect 1/0;\ncommit;\n' >/tmp/99999999999999_probe.sql
if bash /migration-sql.sh /tmp/99999999999999_probe.sql | sql >/dev/null 2>&1; then exit 1; fi
[[ $(sql -Atc "select to_regclass('public.rollback_probe') is null and not exists(select from supabase_migrations.schema_migrations where version='99999999999999_probe')") == t ]]
sql -c 'select count(*) as applied from supabase_migrations.schema_migrations'
BASH
docker exec -i "$db" psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1 -f - \
  < scripts/test-supabase-migrations.sql
for check in scripts/checks/*.sql; do
  echo "Test: $check"
  docker exec -i "$db" psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1 -f - < "$check"
done

if [[ -n ${DRAW_REPAIR_FIXTURE:-} ]]; then
  source scripts/draw-repair/test.sh "$DRAW_REPAIR_FIXTURE"
fi

if [[ ${PREDIKTA_GENERATE_TYPES:-0} == 1 ]]; then
  # Wygeneruj kontrakt z tej samej efemerycznej bazy, bez portów hosta.
  types=$(docker run --rm --pull=never --network "$network" \
    -e PG_META_DB_HOST=db -e PG_META_DB_PASSWORD="$password" \
    -e PG_META_GENERATE_TYPES=typescript -e PG_META_GENERATE_TYPES_INCLUDED_SCHEMAS=public \
    -e PG_META_GENERATE_TYPES_DETECT_ONE_TO_ONE_RELATIONSHIPS=true -e PG_META_POSTGREST_VERSION=14.8 \
    --entrypoint node supabase/postgres-meta:v0.96.3 dist/server/server.js)
  [[ $types == 'export type Json ='* && $types == *'qualified_draw_results:'* && $types == *'} as const'* ]]
  printf '%s\n' "$types" | node_modules/.bin/prettier --parser typescript >src/integrations/supabase/types.ts
fi

if [[ ${PREDIKTA_TEST_REST:-0} == 1 ]]; then
  start rest -e PGRST_DB_MAX_ROWS=1000 -e PGRST_DB_URI="postgres://authenticator:$password@db:5432/postgres" \
    -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$jwt" -e PGRST_DB_SCHEMAS=public postgrest/postgrest:v14.8
  ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "${ids[-1]}")
  [[ -n $ip ]]
  for ((i=0;i<30;i++)); do
    if curl --noproxy '*' -fsS "http://$ip:3000/" >/dev/null 2>&1; then break; fi
    sleep 1
  done
  make_token() {
    node -e 'const crypto=require("node:crypto");
      const encode=v=>Buffer.from(JSON.stringify(v)).toString("base64url");
      const message=encode({alg:"HS256",typ:"JWT"})+"."+encode({role:process.argv[2],sub:process.argv[3],aal:process.argv[4],exp:Math.floor(Date.now()/1000)+600});
      console.log(message+"."+crypto.createHmac("sha256",process.argv[1]).update(message).digest("base64url"))' "$jwt" "$@"
  }
  export VITE_SUPABASE_URL="http://$ip:3000" PREDIKTA_TEST_DIRECT_REST=1
  VITE_SUPABASE_PUBLISHABLE_KEY=$(make_token anon)
  SUPABASE_SERVICE_ROLE_KEY=$(make_token service_role)
  export VITE_SUPABASE_PUBLISHABLE_KEY SUPABASE_SERVICE_ROLE_KEY
  source scripts/checks/access-rest.sh
  npm run test -- src/test/integration --maxWorkers=1
fi
docker exec -i "$db" bash -seu < scripts/checks/ai-locks.sh
