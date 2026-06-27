#!/usr/bin/env bash
set -euo pipefail

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || { printf 'Brak wymaganej komendy: %s\n' "$1" >&2; exit 1; }
}

require_cmd curl
require_cmd psql
require_cmd python3
require_cmd date

log() {
  printf '%s draws-sync-cron: %s\n' "$(date -Is)" "$*"
}

mint_jwt() {
  JWT_SECRET_FOR_SIGN="$1" SUPER_ADMIN_ID_FOR_SIGN="$2" python3 - <<'PY'
import base64
import hashlib
import hmac
import json
import os
import sys
import time

secret = os.environ.get("JWT_SECRET_FOR_SIGN", "")
sub = os.environ.get("SUPER_ADMIN_ID_FOR_SIGN", "")
if not secret or not sub:
    raise SystemExit(1)

def b64(data: bytes) -> bytes:
    return base64.urlsafe_b64encode(data).rstrip(b"=")

header = {"alg": "HS256", "typ": "JWT"}
payload = {
    "sub": sub,
    "role": "authenticated",
    "aud": "authenticated",
    "iss": "supabase",
    "iat": int(time.time()),
    "exp": int(time.time()) + 300,
}
signing_input = b".".join([
    b64(json.dumps(header, separators=(",", ":")).encode()),
    b64(json.dumps(payload, separators=(",", ":")).encode()),
])
signature = b64(hmac.new(secret.encode(), signing_input, hashlib.sha256).digest())
print((signing_input + b"." + signature).decode())
PY
}

get_super_admin_id() {
  local dsn="postgresql://postgres:${POSTGRES_PASSWORD_URI}@${POSTGRES_HOST:-db}:${POSTGRES_PORT:-5432}/${POSTGRES_DB:-postgres}?sslmode=require"
  psql "$dsn" -tA -c "SELECT user_id FROM public.user_roles WHERE role='super_admin' ORDER BY user_id LIMIT 1;" | tr -d '[:space:]'
}

build_lookback_window() {
  local tz="${DRAW_SYNC_CRON_TZ:-Europe/Warsaw}"
  local lookback_days="${DRAW_SYNC_CRON_LOOKBACK_DAYS:-14}"
  local end_date start_date

  end_date="$(TZ="$tz" date +%F)"
  start_date="$(TZ="$tz" date -d "${lookback_days} days ago" +%F)"
  printf '%s %s\n' "$start_date" "$end_date"
}

sleep_until_next_run() {
  local tz="${DRAW_SYNC_CRON_TZ:-Europe/Warsaw}"
  local hour="${DRAW_SYNC_CRON_HOUR:-03}"
  local minute="${DRAW_SYNC_CRON_MINUTE:-05}"
  local now_epoch target_epoch

  now_epoch="$(date +%s)"
  target_epoch="$(TZ="$tz" date -d "today ${hour}:${minute}" +%s)"
  if [ "$target_epoch" -le "$now_epoch" ]; then
    target_epoch="$(TZ="$tz" date -d "tomorrow ${hour}:${minute}" +%s)"
  fi

  printf '%s' "$((target_epoch - now_epoch))"
}

run_once() {
  if [ -z "${LOTTO_API_KEY:-}" ]; then
    log "LOTTO_API_KEY nie jest ustawiony, pomijam dzisiejszy sync"
    return 0
  fi

  local super_admin_id jwt response sync_url
  super_admin_id="$(get_super_admin_id)"
  if [ -z "$super_admin_id" ]; then
    log "Nie znaleziono użytkownika super_admin"
    return 1
  fi

  jwt="$(mint_jwt "${JWT_SECRET}" "$super_admin_id")"
  sync_url="${DRAW_SYNC_CURRENT_URL:-http://admincore-api:8787/api/draws/sync-current}"
  read -r date_from date_to <<EOF
$(build_lookback_window)
EOF

  response="$(curl -fsS -X POST "$sync_url" \
    -H "Authorization: Bearer ${jwt}" \
    -H "apikey: ${ANON_KEY}" \
    -H "Content-Type: application/json" \
    -d "{\"date_from\":\"${date_from}T00:00:00.000Z\",\"date_to\":\"${date_to}T23:59:59.999Z\"}")"

  log "${response}"
}

if [ "${DRAW_SYNC_CRON_ONCE:-false}" = "true" ]; then
  run_once
  exit 0
fi

log "Scheduler wystartował, następne uruchomienie zgodnie z ${DRAW_SYNC_CRON_HOUR:-03}:${DRAW_SYNC_CRON_MINUTE:-05} (${DRAW_SYNC_CRON_TZ:-Europe/Warsaw})"
while true; do
  sleep_for="$(sleep_until_next_run)"
  log "Następny sync aktualnych wyników za ${sleep_for}s"
  sleep "$sleep_for"
  run_once || true
done
