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
  psql "$(get_dsn)" -tA -c "SELECT user_id FROM public.user_roles WHERE role='super_admin' ORDER BY user_id LIMIT 1;" | tr -d '[:space:]'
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

build_auth_headers() {
  local jwt="$1"
  printf -- '-H "Authorization: Bearer %s" -H "apikey: %s" -H "Content-Type: application/json"' \
    "$jwt" "${ANON_KEY}"
}

authenticate() {
  if [ -z "${LOTTO_API_KEY:-}" ]; then
    log "LOTTO_API_KEY nie jest ustawiony, pomijam sync"
    return 1
  fi
  local super_admin_id jwt
  super_admin_id="$(get_super_admin_id)"
  if [ -z "$super_admin_id" ]; then
    log "Nie znaleziono użytkownika super_admin"
    return 1
  fi
  jwt="$(mint_jwt "${JWT_SECRET}" "$super_admin_id")"
  printf '%s' "$jwt"
}

run_sync_current() {
  local jwt="$1" auth_url="${BASE_API_URL:-http://admincore-api:8787}"
  read -r date_from date_to <<EOF
$(build_lookback_window)
EOF
  local body="{\"date_from\":\"${date_from}T00:00:00.000Z\",\"date_to\":\"${date_to}T23:59:59.999Z\"}"
  log "sync-current: date_from=${date_from} date_to=${date_to}"
  eval curl -fsS -X POST "$auth_url/api/draws/sync-current" \
    $(build_auth_headers "$jwt") \
    -d "$body" 2>&1 | python3 -c "import sys,json; d=json.load(sys.stdin); print(json.dumps({'status':d.get('status'),'created':d.get('totals',{}).get('created'),'failed':d.get('totals',{}).get('failed')}))"
}

run_trigger_sync() {
  local jwt="$1" game_key="$2" auth_url="${BASE_API_URL:-http://admincore-api:8787}"
  local game_id
  game_id="$(get_game_id_by_key "$game_key")"
  if [ -z "$game_id" ]; then
    log "trigger-sync: gra '$game_key' nie znaleziona, pomijam"
    return 1
  fi
  read -r date_from date_to <<EOF
$(build_lookback_window)
EOF
  local body="{\"game_id\":\"${game_id}\",\"date_from\":\"${date_from}T00:00:00.000Z\",\"date_to\":\"${date_to}T23:59:59.999Z\"}"
  log "trigger-sync: game=${game_key} date_from=${date_from} date_to=${date_to}"
  eval curl -fsS -X POST "$auth_url/api/draws/trigger-sync" \
    $(build_auth_headers "$jwt") \
    -d "$body" 2>&1 | python3 -c "import sys,json; d=json.load(sys.stdin); print(json.dumps({'game':d.get('game_key','$game_key'),'status':d.get('status'),'created':d.get('created'),'updated':d.get('updated')}))"
}

run_sync_prizes() {
  local jwt="$1" auth_url="${BASE_API_URL:-http://admincore-api:8787}"
  read -r date_from date_to <<EOF
$(build_lookback_window)
EOF
  local game_param=""
  if [ -n "${DRAW_SYNC_GAME_KEYS:-}" ]; then
    local first_game="${DRAW_SYNC_GAME_KEYS%%,*}"
    local game_id
    game_id="$(get_game_id_by_key "$first_game")"
    [ -n "$game_id" ] && game_param=",\"game_id\":\"${game_id}\""
  fi
  local body="{\"date_from\":\"${date_from}T00:00:00.000Z\",\"date_to\":\"${date_to}T23:59:59.999Z\"${game_param}}"
  log "sync-prizes${game_param}"
  eval curl -fsS -X POST "$auth_url/api/draws/sync-prizes" \
    $(build_auth_headers "$jwt") \
    -d "$body" 2>&1 | python3 -c "import sys,json; d=json.load(sys.stdin); print(json.dumps({'status':d.get('status'),'tier_rows_upserted':d.get('totals',{}).get('tier_rows_upserted')}))" 2>/dev/null || log "sync-prizes: OK (no output)"
}

run_sync_jackpots() {
  local jwt="$1" auth_url="${BASE_API_URL:-http://admincore-api:8787}"
  local body="{}"
  log "sync-jackpots"
  eval curl -fsS -X POST "$auth_url/api/draws/sync-jackpots" \
    $(build_auth_headers "$jwt") \
    -d "$body" 2>&1 | python3 -c "import sys,json; d=json.load(sys.stdin); print(json.dumps({'status':d.get('status'),'jackpot_snapshots':d.get('totals',{}).get('jackpot_snapshots_upserted')}))" 2>/dev/null || log "sync-jackpots: OK (no output)"
}

run_sync_highest_wins() {
  local jwt="$1" auth_url="${BASE_API_URL:-http://admincore-api:8787}"
  local body="{}"
  log "sync-highest-wins"
  eval curl -fsS -X POST "$auth_url/api/draws/sync-highest-wins" \
    $(build_auth_headers "$jwt") \
    -d "$body" 2>&1 | python3 -c "import sys,json; d=json.load(sys.stdin); print(json.dumps({'status':d.get('status'),'rows':len(d.get('results',[]))}))" 2>/dev/null || log "sync-highest-wins: OK (no output)"
}

run_once() {
  local jwt
  jwt="$(authenticate)" || return 1

  # Mode: per-game triggers (DRAW_SYNC_GAME_KEYS set)
  if [ -n "${DRAW_SYNC_GAME_KEYS:-}" ]; then
    IFS=',' read -ra GAMES <<< "$DRAW_SYNC_GAME_KEYS"
    for game_key in "${GAMES[@]}"; do
      game_key="$(echo "$game_key" | xargs)"
      run_trigger_sync "$jwt" "$game_key" || true
    done
  else
    # Default: sync-current (all games)
    run_sync_current "$jwt"
  fi

  # Optional: sync prizes
  if [ "${DRAW_SYNC_DO_PRIZES:-0}" = "1" ]; then
    run_sync_prizes "$jwt"
  fi

  # Optional: sync jackpots
  if [ "${DRAW_SYNC_DO_JACKPOTS:-0}" = "1" ]; then
    run_sync_jackpots "$jwt"
  fi

  # Optional: sync highest wins
  if [ "${DRAW_SYNC_DO_HIGHEST_WINS:-0}" = "1" ]; then
    run_sync_highest_wins "$jwt"
  fi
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
    run_once || true
    log "Następny sync za ${DRAW_SYNC_INTERVAL_SECONDS}s"
    sleep "$DRAW_SYNC_INTERVAL_SECONDS"
  done
fi

log "Scheduler wystartował, następne uruchomienie zgodnie z ${DRAW_SYNC_CRON_HOUR:-03}:${DRAW_SYNC_CRON_MINUTE:-05} (${DRAW_SYNC_CRON_TZ:-Europe/Warsaw})"
while true; do
  sleep_for="$(sleep_until_next_run)"
  log "Następny sync za ${sleep_for}s"
  sleep "$sleep_for"
  run_once || true
done
