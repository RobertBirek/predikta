#!/usr/bin/env bash
set -euo pipefail

if [ ! -f "deploy/.env" ]; then
  printf 'Brak deploy/.env\n' >&2
  exit 1
fi

docker compose --env-file deploy/.env -f deploy/compose.yaml exec db \
  psql -U postgres -d postgres -c "
    select
      job_type,
      status,
      game_id,
      records_created,
      records_updated,
      records_skipped,
      created_at,
      finished_at,
      error_message
    from draw_sync_jobs
    order by created_at desc
    limit 30;
  "
