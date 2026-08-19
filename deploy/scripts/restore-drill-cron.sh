#!/usr/bin/env bash
# Controlled restore drill: restores an authenticated backup only into scratch.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/lib/backup-health.sh"
source "${SCRIPT_DIR}/lib/restore-drill-guards.sh"

BACKUP_HEALTH_FILE="${BACKUP_HEALTH_FILE:-/app/ops-logs/backup-health.state}"
TMP_DIR=""
DATABASE_CREATED=false
CURRENT_STAGE=unknown
LATEST_KEY=""
STARTED_AT=0
STARTED_AT_MS=0

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    printf 'Brak wymaganej komendy: %s\n' "$1" >&2
    exit 1
  }
}

log() {
  printf '%s restore-drill: %s\n' "$(date -Is)" "$*"
}

drill_health_set() {
  local key="$1" value="${2:-}"
  case "$key" in
    drill_last_result|drill_cleanup_last_result)
      case "$value" in success|failed|skipped) ;; *) return 1 ;; esac
      ;;
    drill_success_at|drill_last_attempt_at)
      [[ "$value" =~ ^[0-9]+$ ]] || return 1
      ;;
    drill_last_stage|drill_last_error_stage|drill_cleanup_last_error_stage)
      value="$(restore_drill_stage "$value")"
      ;;
    *)
      return 1
      ;;
  esac
  backup_health_set "$BACKUP_HEALTH_FILE" "$key" "$value"
}

psql_admin() {
  restore_drill_assert_database "$RESTORE_DRILL_DATABASE"
  PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}" \
    psql -h "${POSTGRES_HOST:-db}" -p "${POSTGRES_PORT:-5432}" -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"
}

psql_scratch() {
  restore_drill_assert_database "$RESTORE_DRILL_DATABASE"
  PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}" \
    psql -h "${POSTGRES_HOST:-db}" -p "${POSTGRES_PORT:-5432}" -U postgres -d predikta_restore_drill -v ON_ERROR_STOP=1 "$@"
}

report_http() {
  local result="$1" stage="$2" duration="$3" archive_key="$4" endpoint payload
  endpoint="${BASE_API_URL:-http://admincore-api:8787}/api/backups/drills/report"
  [ -n "${JWT:-}" ] && [ -n "${ANON_KEY:-}" ] || return 0
  payload="$(RESTORE_DRILL_RESULT="$result" RESTORE_DRILL_STAGE="$stage" RESTORE_DRILL_DURATION="$duration" RESTORE_DRILL_ARCHIVE_KEY="$archive_key" node --input-type=module - <<'NODE'
const duration = Number(process.env.RESTORE_DRILL_DURATION);
process.stdout.write(JSON.stringify({
  status: process.env.RESTORE_DRILL_RESULT,
  archive_key: process.env.RESTORE_DRILL_ARCHIVE_KEY || null,
  stage: process.env.RESTORE_DRILL_STAGE,
  duration_ms: Number.isSafeInteger(duration) && duration >= 0 ? duration : 0,
}));
NODE
)"
  curl -fsS --max-time 15 -X POST "$endpoint" \
    -H "Authorization: Bearer ${JWT}" \
    -H "apikey: ${ANON_KEY}" \
    -H "Content-Type: application/json" \
    -d "$payload" >/dev/null 2>&1 || true
}

cleanup() {
  local primary_exit_code=$? cleanup_failed=false report_result report_stage now duration
  set +e

  if [ "$DATABASE_CREATED" = true ]; then
    if ! restore_drill_assert_database "$RESTORE_DRILL_DATABASE" ||
      ! psql_admin -c "DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);" >/dev/null 2>&1; then
      cleanup_failed=true
    else
      DATABASE_CREATED=false
    fi
  fi
  if [ -n "$TMP_DIR" ] && ! rm -rf "$TMP_DIR"; then
    cleanup_failed=true
  fi

  if [ "$cleanup_failed" = true ]; then
    drill_health_set drill_cleanup_last_result failed
    drill_health_set drill_cleanup_last_error_stage cleanup
  else
    drill_health_set drill_cleanup_last_result success
  fi

  if [ "$primary_exit_code" -ne 0 ]; then
    report_result=failed
    report_stage="$(restore_drill_stage "$CURRENT_STAGE")"
    drill_health_set drill_last_result failed
    drill_health_set drill_last_error_stage "$report_stage"
    log "restore drill nieudany (etap=$report_stage)"
  elif [ "$cleanup_failed" = true ]; then
    report_result=failed
    report_stage=cleanup
    drill_health_set drill_last_result failed
    drill_health_set drill_last_error_stage cleanup
    log "restore drill nieudany (etap=cleanup)"
  else
    report_result=succeeded
    report_stage=cleanup
    drill_health_set drill_success_at "$(date +%s)"
    drill_health_set drill_last_result success
  fi
  drill_health_set drill_last_stage cleanup

  now="$(date +%s%3N)"
  duration=0
  if [[ "$STARTED_AT_MS" =~ ^[1-9][0-9]*$ ]] && [ "$now" -ge "$STARTED_AT_MS" ]; then
    duration=$((10#$now - 10#$STARTED_AT_MS))
  fi
  report_http "$report_result" "$report_stage" "$duration" "$LATEST_KEY"

  # A cleanup failure must not replace the operation's original failure code.
  if [ "$primary_exit_code" -ne 0 ]; then
    return "$primary_exit_code"
  fi
  [ "$cleanup_failed" = false ] || return 1
}

restore_drill_verify_record_counts() {
  local restore_directory="$1" record_counts_file table expected actual
  record_counts_file="$TMP_DIR/record-counts"
  restore_drill_record_counts "$restore_directory" > "$record_counts_file"
  while IFS=$'\t' read -r table expected; do
    actual="$(psql_scratch -tAc "SELECT count(*) FROM public.$table;" 2>/dev/null)"
    [ "$actual" = "$expected" ] || return 1
  done < "$record_counts_file"
}

main() {
  if [ "${RESTORE_DRILL_ENABLED:-false}" != "true" ]; then
    return 0
  fi

  for command in curl openssl tar sha256sum psql node; do
    require_cmd "$command"
  done

  trap cleanup EXIT INT TERM
  TMP_DIR="$(mktemp -d)"
  ARCHIVE_PATH="$TMP_DIR/backup.tar.gz.enc"
  DECRYPTED_ARCHIVE_PATH="$TMP_DIR/backup.tar.gz"
  RESTORE_DIR="$TMP_DIR/restore"
  mkdir -p "$RESTORE_DIR"

  BACKUP_DECRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-${BACKUP_SIGNING_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"
  BACKUP_VERIFICATION_KEY="${BACKUP_SIGNING_KEY:-${BACKUP_ENCRYPTION_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"
  [ -n "$BACKUP_DECRYPTION_KEY" ] && [ -n "$BACKUP_VERIFICATION_KEY" ] || return 1

  STARTED_AT="$(date +%s)"
  STARTED_AT_MS="$(date +%s%3N)"
  drill_health_set drill_last_attempt_at "$STARTED_AT"
  CURRENT_STAGE=download
  LATEST_KEY="$(node "${SCRIPT_DIR}/s3-backup-sync.mjs" --latest-key 2>/dev/null)"
  [ -n "$LATEST_KEY" ] || return 1
  node "${SCRIPT_DIR}/s3-backup-sync.mjs" --download "$LATEST_KEY" --out "$ARCHIVE_PATH" >/dev/null 2>&1

  CURRENT_STAGE=decrypt
  BACKUP_ENCRYPTION_KEY="$BACKUP_DECRYPTION_KEY" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
    -pass env:BACKUP_ENCRYPTION_KEY \
    -in "$ARCHIVE_PATH" \
    -out "$DECRYPTED_ARCHIVE_PATH" >/dev/null 2>&1
  tar -xzf "$DECRYPTED_ARCHIVE_PATH" -C "$RESTORE_DIR" >/dev/null 2>&1
  restore_drill_require_backup_files "$RESTORE_DIR"

  CURRENT_STAGE=signature
  restore_drill_validate_signature "$RESTORE_DIR" "$BACKUP_VERIFICATION_KEY" >/dev/null 2>&1
  CURRENT_STAGE=checksums
  restore_drill_validate_checksums "$RESTORE_DIR" >/dev/null 2>&1

  restore_drill_assert_database "$RESTORE_DRILL_DATABASE"
  psql_admin -c "DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);" >/dev/null
  psql_admin -c "CREATE DATABASE predikta_restore_drill;" >/dev/null
  DATABASE_CREATED=true

  CURRENT_STAGE=schema
  psql_scratch < "$RESTORE_DIR/roles.sql" >/dev/null 2>&1
  psql_scratch < "$RESTORE_DIR/schema.sql" >/dev/null 2>&1
  CURRENT_STAGE=data
  psql_scratch < "$RESTORE_DIR/data.sql" >/dev/null 2>&1

  CURRENT_STAGE=verify
  for schema in public auth storage _realtime; do
    psql_scratch -tAc "SELECT 1 FROM pg_namespace WHERE nspname = '$schema';" 2>/dev/null | grep -qx 1
  done
  for table in draw_results draw_result_tiers profiles draw_games; do
    psql_scratch -tAc "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '$table';" 2>/dev/null | grep -qx 1
  done
  restore_drill_verify_record_counts "$RESTORE_DIR"
  log "restore drill zakończony"
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  main "$@"
fi
