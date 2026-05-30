#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    printf 'Brak wymaganej komendy: %s\n' "$1" >&2
    exit 1
  }
}

require_cmd curl
require_cmd docker
require_cmd python3

set -a
. "${ENV_FILE}"
set +a

COMPOSE_CMD=(docker compose --env-file "${ENV_FILE}" -f "${DEPLOY_DIR}/compose.yaml")
APP_URL="${APP_BASE_URL}"
SUPABASE_URL="${VITE_SUPABASE_URL}"

check_code() {
  local url="$1"
  shift
  curl -ksS -o /tmp/admincore-smoke.out -w '%{http_code}' "$@" "$url"
}

printf 'Sprawdzanie kontenerów...\n'
"${COMPOSE_CMD[@]}" ps

printf 'Sprawdzanie frontendu...\n'
frontend_code="$(check_code "${APP_URL}/")"
if [ "${frontend_code}" -lt 200 ] || [ "${frontend_code}" -ge 400 ]; then
  printf 'Frontend niedostępny: HTTP %s\n' "${frontend_code}" >&2
  exit 1
fi

printf 'Sprawdzanie /api/bootstrap/status...\n'
bootstrap_body="$(curl -ksS "${APP_URL}/api/bootstrap/status")"
python3 - <<'PY' "${bootstrap_body}"
import json
import sys

payload = json.loads(sys.argv[1])
status = payload.get("status")
if status not in {"ready", "needs_setup", "invalid_config", "incompatible_version"}:
    raise SystemExit(f"Nieoczekiwany status bootstrap: {status}")
print(f"bootstrap.status={status}")
PY

printf 'Sprawdzanie Supabase Auth...\n'
auth_code="$(check_code "${SUPABASE_URL}/auth/v1/health" -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${ANON_KEY}")"
if [ "${auth_code}" != "200" ]; then
  printf 'Auth health failed: HTTP %s\n' "${auth_code}" >&2
  exit 1
fi

printf 'Sprawdzanie Supabase REST...\n'
rest_code="$(check_code "${SUPABASE_URL}/rest/v1/" -H "apikey: ${ANON_KEY}" -H "Authorization: Bearer ${ANON_KEY}")"
case "${rest_code}" in
  200|404)
    ;;
  *)
    printf 'REST endpoint failed: HTTP %s\n' "${rest_code}" >&2
    exit 1
    ;;
esac

printf 'Smoke test zakończony pomyślnie.\n'
