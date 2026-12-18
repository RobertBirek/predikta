#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
image="${PREDIKTA_TEST_POSTGRES_IMAGE_ID:-}"
if [[ -z "$image" && "${CI:-}" != true ]]; then
  image="$(docker image inspect --format '{{.Id}}' postgres:16-alpine)"
fi
[[ "$image" =~ ^sha256:[a-f0-9]{64}$ ]] || exit 1
docker run --rm --pull=never --network none --user postgres --tmpfs /tmp:size=512m,mode=1777 \
  -v "$PWD/src/test/sql:/repo/src/test/sql:ro" \
  -v "$PWD/supabase/migrations:/repo/supabase/migrations:ro" \
  --entrypoint sh "$image" -ec '
    export PGDATA=/tmp/pgdata
    initdb -A trust --locale=C >/dev/null
    pg_ctl -o "-c listen_addresses= -k /tmp" -w start >/dev/null
    psql -X -q -h /tmp -U postgres -v ON_ERROR_STOP=1 \
      -f /repo/src/test/sql/check-gaps.sql -f /repo/src/test/sql/statistics.sql \
      -f /repo/src/test/sql/privacy.sql
  '
python3 -B scripts/test-expand.py "$image"
