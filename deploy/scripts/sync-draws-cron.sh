#!/usr/bin/env bash
set -euo pipefail

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || { printf 'Brak wymaganej komendy: %s\n' "$1" >&2; exit 1; }
}

require_cmd curl
require_cmd psql
require_cmd python3
require_cmd date

LOG_PREFIX="${DRAW_SYNC_LOG_PREFIX:-draws-sync-cron}"

log() {
  printf '%s %s: %s\n' "$(date -Is)" "$LOG_PREFIX" "$*"
}

get_dsn() {
  printf 'postgresql://postgres:%s@%s:%s/%s?sslmode=require' \
    "${POSTGRES_PASSWORD_URI}" \
    "${POSTGRES_HOST:-db}" \
    "${POSTGRES_PORT:-5432}" \
    "${POSTGRES_DB:-postgres}"
}

mint_jwt() {
  local jwt_secret="$1" super_admin_id="$2"
  JWT_SECRET_FOR_SIGN="$jwt_secret" SUPER_ADMIN_ID_FOR_SIGN="$super_admin_id" python3 - <<'PY'
import base64, hashlib, hmac, json, os, sys, time
secret = os.environ.get("JWT_SECRET_FOR_SIGN", "")
sub = os.environ.get("SUPER_ADMIN_ID_FOR_SIGN", "")
if not secret or not sub: raise SystemExit(1)
def b64(d): return base64.urlsafe_b64encode(d).rstrip(b"=")
h = json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode()
p = json.dumps({"sub": sub, "role": "authenticated", "aud": "authenticated", "iss": "supabase", "iat": int(time.time()), "exp": int(time.time()) + 3600}, separators=(",", ":")).encode()
si = b".".join([b64(h), b64(p)])
print((si + b"." + b64(hmac.new(secret.encode(), si, hashlib.sha256).digest())).decode())
PY
}

get_super_admin_id() {
  psql "$(get_dsn)" -tA -c "SELECT r.user_id FROM public.user_roles r JOIN public.profiles p ON p.user_id=r.user_id WHERE r.role='super_admin' AND p.account_status='active' AND p.deleted_at IS NULL ORDER BY r.user_id LIMIT 1;" | tr -d '[:space:]'
}

get_game_id_by_key() {
  local key="$1"
  psql "$(get_dsn)" -tA -c "SELECT id::text FROM public.draw_games WHERE key='${key//\'/\'\'}' LIMIT 1;" | tr -d '[:space:]'
}

build_lookback_window() {
  local tz="${DRAW_SYNC_CRON_TZ:-Europe/Warsaw}"
  local lookback="${DRAW_SYNC_CRON_LOOKBACK_DAYS:-14}"
  local end_date start_date
  end_date="$(TZ="$tz" date +%F)"
  start_date="$(TZ="$tz" date -d "${lookback} days ago" +%F)"
  printf '%s %s\n' "$start_date" "$end_date"
}

authenticate() {
  if [ -z "${LOTTO_API_KEY:-}" ]; then
    log "LOTTO_API_KEY nie jest ustawiony, pomijam sync" >&2
    return 1
  fi
  local super_admin_id jwt
  super_admin_id="$(get_super_admin_id)"
  if [ -z "$super_admin_id" ]; then
    log "Nie znaleziono aktywnego użytkownika super_admin" >&2
    return 1
  fi
  jwt="$(mint_jwt "${JWT_SECRET}" "$super_admin_id")" || return 1
  printf '%s' "$jwt"
}

post_sync() {
  local jwt="$1" endpoint="$2" body="$3" response
  if ! response="$(curl -fsS -X POST "${BASE_API_URL:-http://admincore-api:8787}/api/draws/$endpoint" \
    -H "Authorization: Bearer ${jwt}" \
    -H "X-Draw-Trigger: cron" \
    -H "apikey: ${ANON_KEY}" \
    -H "Content-Type: application/json" \
    -d "$body")"; then
    log "$endpoint: niepowodzenie żądania HTTP" >&2
    return 1
  fi
  if ! python3 -c '
import json, sys
try:
    payload = json.load(sys.stdin)
    failed = payload.get("totals", {}).get("failed", 0)
    if payload.get("status") == "completed" and type(failed) is int and failed == 0:
        sys.exit(0)
except (ValueError, AttributeError):
    pass
sys.exit(1)
' <<< "$response"; then
    log "$endpoint: niepowodzenie synchronizacji lub błędna odpowiedź API" >&2
    return 1
  fi
  log "$endpoint: completed"
}

run_sync_current() {
  local jwt="$1"
  read -r date_from date_to <<EOF
$(build_lookback_window)
EOF
  local body="{\"date_from\":\"${date_from}T00:00:00.000Z\",\"date_to\":\"${date_to}T23:59:59.999Z\"}"
  log "sync-current: date_from=${date_from} date_to=${date_to}"
  post_sync "$jwt" sync-current "$body"
}

run_trigger_sync() {
  local jwt="$1" game_key="$2"
  local game_id
  game_id="$(get_game_id_by_key "$game_key")"
  if [ -z "$game_id" ]; then
    log "trigger-sync: gra '$game_key' nie znaleziona, pomijam"
    return 1
  fi
  if [[ -n "${DRAW_SYNC_RETRY_DAY:-}" ]]; then
    [[ "${DRAW_SYNC_CRON_ONCE:-}" == true ]] || return 1
    [[ "$DRAW_SYNC_RETRY_DAY" == "$(TZ=Europe/Warsaw date +%F)" ||
       "$DRAW_SYNC_RETRY_DAY" == "$(TZ=Europe/Warsaw date -d yesterday +%F)" ]] || return 1
    date_from=$DRAW_SYNC_RETRY_DAY
    date_to=$date_from
  else
    read -r date_from date_to <<<"$(build_lookback_window)"
  fi
  local body="{\"game_id\":\"${game_id}\",\"date_from\":\"${date_from}T00:00:00.000Z\",\"date_to\":\"${date_to}T23:59:59.999Z\"}"
  log "trigger-sync: game=${game_key} date_from=${date_from} date_to=${date_to}"
  post_sync "$jwt" trigger-sync "$body"
}

run_sync_prizes() {
  local jwt="$1"
  read -r date_from date_to <<EOF
$(build_lookback_window)
EOF
  local game_param="" game_key game_id body failed=0
  local -a keys=("")
  if [ -n "${DRAW_SYNC_GAME_KEYS:-}" ]; then
    IFS=',' read -ra keys <<< "$DRAW_SYNC_GAME_KEYS"
  fi
  for game_key in "${keys[@]}"; do
    if [ -n "${DRAW_SYNC_GAME_KEYS:-}" ]; then
      game_key="${game_key//[[:space:]]/}"
      if ! game_id="$(get_game_id_by_key "$game_key")" || [[ -z "$game_id" ]]; then
        log "sync-prizes: nie znaleziono gry $game_key"
        failed=1
        continue
      fi
      game_param=",\"game_id\":\"${game_id}\""
    fi
    body="{\"date_from\":\"${date_from}T00:00:00.000Z\",\"date_to\":\"${date_to}T23:59:59.999Z\"${game_param}}"
    log "sync-prizes: game=${game_key:-all} date_from=$date_from date_to=$date_to"
    post_sync "$jwt" sync-prizes "$body" || failed=1
  done
  return "$failed"
}

run_once() {
  local jwt failed=0
  jwt="$(authenticate)" || return 1

  # Mode: per-game triggers (DRAW_SYNC_GAME_KEYS set)
  if [ -n "${DRAW_SYNC_GAME_KEYS:-}" ]; then
    IFS=',' read -ra GAMES <<< "$DRAW_SYNC_GAME_KEYS"
    for game_key in "${GAMES[@]}"; do
      game_key="$(echo "$game_key" | xargs)"
      run_trigger_sync "$jwt" "$game_key" || failed=1
    done
  else
    # Default: sync-current (all games)
    run_sync_current "$jwt" || failed=1
  fi

  # Optional: sync prizes
  if [ "${DRAW_SYNC_DO_PRIZES:-0}" = "1" ]; then
    run_sync_prizes "$jwt" || failed=1
  fi

  # Optional: sync jackpots
  if [ "${DRAW_SYNC_DO_JACKPOTS:-0}" = "1" ]; then
    post_sync "$jwt" sync-jackpots '{}' || failed=1
  fi

  # Optional: sync highest wins
  if [ "${DRAW_SYNC_DO_HIGHEST_WINS:-0}" = "1" ]; then
    post_sync "$jwt" sync-highest-wins '{}' || failed=1
  fi
  return "$failed"
}

sleep_until_next_run() {
  local tz="${DRAW_SYNC_CRON_TZ:-Europe/Warsaw}"
  local hour="${DRAW_SYNC_CRON_HOUR:-03}"
  local minute="${DRAW_SYNC_CRON_MINUTE:-05}"
  local now_epoch target_epoch
  now_epoch="$(date +%s)"
  target_epoch="$(TZ="$tz" date -d "today ${hour}:${minute}" +%s 2>/dev/null || echo 0)"
  if [ "$target_epoch" -le "$now_epoch" ]; then
    target_epoch="$(TZ="$tz" date -d "tomorrow ${hour}:${minute}" +%s 2>/dev/null || echo 0)"
  fi
  printf '%s' $((target_epoch - now_epoch))
}

# === Main ===

if [ "${DRAW_SYNC_CRON_ONCE:-false}" = "true" ]; then
  run_once
  exit 0
fi

if [ -n "${DRAW_SYNC_INTERVAL_SECONDS:-}" ]; then
  log "Tryb interwałowy: co ${DRAW_SYNC_INTERVAL_SECONDS}s"
  while true; do
    run_once || log "Niepowodzenie przebiegu, ponowię zgodnie z harmonogramem" >&2
    log "Następny sync za ${DRAW_SYNC_INTERVAL_SECONDS}s"
    sleep "$DRAW_SYNC_INTERVAL_SECONDS"
  done
fi

log "Scheduler wystartował, następne uruchomienie zgodnie z ${DRAW_SYNC_CRON_HOUR:-03}:${DRAW_SYNC_CRON_MINUTE:-05} (${DRAW_SYNC_CRON_TZ:-Europe/Warsaw})"
while true; do
  sleep_for="$(sleep_until_next_run)"
  log "Następny sync za ${sleep_for}s"
  sleep "$sleep_for"
  run_once || log "Niepowodzenie przebiegu, ponowię zgodnie z harmonogramem" >&2
done
