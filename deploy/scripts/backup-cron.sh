#!/usr/bin/env bash
# Nocny backup aplikacyjny Predikty (uruchamiany jako usługa cron w compose).
# Tworzy pełny backup przez API i usuwa kopie starsze niż BACKUP_RETENTION_DAYS.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Stan jest współdzielony z monitorem hosta przez mount /app/ops-logs.
source "${SCRIPT_DIR}/lib/backup-health.sh"

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || { printf 'Brak wymaganej komendy: %s\n' "$1" >&2; exit 1; }
}

require_cmd curl
require_cmd psql
require_cmd python3

LOG_PREFIX="${BACKUP_LOG_PREFIX:-backup-cron}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
BACKUP_HEALTH_FILE="${BACKUP_HEALTH_FILE:-/app/ops-logs/backup-health.state}"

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
import base64, hashlib, hmac, json, os, time
secret = os.environ["JWT_SECRET_FOR_SIGN"]; sub = os.environ["SUPER_ADMIN_ID_FOR_SIGN"]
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

run_backup() {
  local jwt="$1" auth_url="${BASE_API_URL:-http://admincore-api:8787}"
  local response
  log "backup: tworzenie..."
  if ! response="$(curl -fsS -X POST "$auth_url/api/backups/create" \
    -H "Authorization: Bearer ${jwt}" \
    -H "apikey: ${ANON_KEY}" \
    -H "Content-Type: application/json" \
    -d "{\"label\":\"automatyczny backup nocny\",\"source_kind\":\"scheduled\"}")"; then
    return 1
  fi
  log "backup: utworzono"
}

prune_old_backups() {
  local jwt="$1" auth_url="${BASE_API_URL:-http://admincore-api:8787}"
  local cutoff now_epoch created_epoch
  cutoff="$(date -d "${RETENTION_DAYS} days ago" +%FT%TZ 2>/dev/null || date -u -d "${RETENTION_DAYS} days ago" +%FT%TZ)"

  local backups
  backups="$(curl -fsS "$auth_url/api/backups" \
    -H "Authorization: Bearer ${jwt}" \
    -H "apikey: ${ANON_KEY}")"

  # Lista ma postać {"backups":[{id, created_at, ...}]} — usuwamy starsze od cutoff.
  local ids
  if ! ids="$(printf '%s' "$backups" | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
    items = data.get("backups", []) if isinstance(data, dict) else data
except Exception:
    raise SystemExit(1)
cutoff = sys.argv[1]
for item in items:
    if isinstance(item, dict) and item.get("created_at", "") < cutoff:
        print(item["id"])
' "$cutoff")"; then
    return 1
  fi

  if [ -z "$ids" ]; then
    log "prune: brak starych backupów do usunięcia"
    return 0
  fi

  for id in $ids; do
    log "prune: usuwanie ${id}"
    curl -fsS -X DELETE "$auth_url/api/backups/${id}" \
      -H "Authorization: Bearer ${jwt}" \
      -H "apikey: ${ANON_KEY}" > /dev/null || return 1
  done
}

run_s3_sync() {
  log "s3: synchronizacja off-site..."
  node /app/deploy/scripts/s3-backup-sync.mjs
}

s3_configuration_state() {
  local configured=0 value
  for value in \
    "${S3_BACKUP_ENDPOINT:-}" \
    "${S3_BACKUP_BUCKET:-}" \
    "${S3_BACKUP_ACCESS_KEY:-}" \
    "${S3_BACKUP_SECRET_KEY:-}"; do
    [ -n "${value}" ] && configured=$((configured + 1))
  done

  case "${configured}" in
    0) printf '%s\n' unconfigured ;;
    4) printf '%s\n' configured ;;
    *) printf '%s\n' partial ;;
  esac
}

run_once() {
  local jwt super_admin_id s3_state
  if ! super_admin_id="$(get_super_admin_id)" || [ -z "${super_admin_id}" ]; then
    backup_health_set "${BACKUP_HEALTH_FILE}" local_last_result failed
    backup_health_set "${BACKUP_HEALTH_FILE}" local_last_error_stage auth
    log "błąd autoryzacji"
    return 1
  fi
  if ! jwt="$(mint_jwt "${JWT_SECRET}" "${super_admin_id}")"; then
    backup_health_set "${BACKUP_HEALTH_FILE}" local_last_result failed
    backup_health_set "${BACKUP_HEALTH_FILE}" local_last_error_stage auth
    log "błąd autoryzacji"
    return 1
  fi
  if ! run_backup "$jwt"; then
    backup_health_set "${BACKUP_HEALTH_FILE}" local_last_result failed
    backup_health_set "${BACKUP_HEALTH_FILE}" local_last_error_stage create
    log "backup: tworzenie nieudane"
    return 1
  fi
  if ! prune_old_backups "$jwt"; then
    backup_health_set "${BACKUP_HEALTH_FILE}" local_last_result failed
    backup_health_set "${BACKUP_HEALTH_FILE}" local_last_error_stage prune
    log "prune: nieudane"
    return 1
  fi

  backup_health_set "${BACKUP_HEALTH_FILE}" local_success_at "$(date +%s)" || return 1
  backup_health_set "${BACKUP_HEALTH_FILE}" local_last_result success || return 1

  s3_state="$(s3_configuration_state)"
  case "${s3_state}" in
    unconfigured)
      backup_health_set "${BACKUP_HEALTH_FILE}" offsite_last_result skipped || return 1
      backup_health_set "${BACKUP_HEALTH_FILE}" offsite_last_stage unconfigured || return 1
      return 0
      ;;
    partial)
      backup_health_set "${BACKUP_HEALTH_FILE}" offsite_last_result failed || return 1
      backup_health_set "${BACKUP_HEALTH_FILE}" offsite_last_error_stage unknown || return 1
      log "s3: niepełna konfiguracja off-site"
      return 1
      ;;
    configured)
      if ! run_s3_sync; then
        backup_health_set "${BACKUP_HEALTH_FILE}" offsite_last_result failed
        backup_health_set "${BACKUP_HEALTH_FILE}" offsite_last_error_stage upload
        log "s3: synchronizacja off-site nieudana"
        return 1
      fi

      backup_health_set "${BACKUP_HEALTH_FILE}" offsite_success_at "$(date +%s)" || return 1
      backup_health_set "${BACKUP_HEALTH_FILE}" offsite_last_result success || return 1
      ;;
  esac
}

sleep_until_next_run() {
  local tz="${BACKUP_CRON_TZ:-Europe/Warsaw}"
  local hour="${BACKUP_CRON_HOUR:-02}"
  local minute="${BACKUP_CRON_MINUTE:-30}"
  local now_epoch target_epoch
  now_epoch="$(date +%s)"
  target_epoch="$(TZ="$tz" date -d "today ${hour}:${minute}" +%s 2>/dev/null || echo 0)"
  [ "${target_epoch}" -le "${now_epoch}" ] && target_epoch="$(TZ="$tz" date -d "tomorrow ${hour}:${minute}" +%s 2>/dev/null || echo 0)"
  log "następny backup za $((target_epoch - now_epoch))s"
  sleep $((target_epoch - now_epoch))
}

if [ "${BACKUP_CRON_ONCE:-false}" = "true" ]; then
  run_once
  exit 0
fi

if [ -n "${BACKUP_INTERVAL_SECONDS:-}" ]; then
  while true; do
    run_once || true
    sleep "${BACKUP_INTERVAL_SECONDS}"
  done
fi

while true; do
  sleep_until_next_run
  run_once || true
done
