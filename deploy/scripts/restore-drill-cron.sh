#!/usr/bin/env bash
# Controlled restore drill: restores an authenticated backup only into scratch.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/lib/backup-health.sh"
source "${SCRIPT_DIR}/lib/restore-drill-guards.sh"

if [ "${RESTORE_DRILL_ENABLED:-false}" != "true" ]; then
  exit 0
fi

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    printf 'Brak wymaganej komendy: %s\n' "$1" >&2
    exit 1
  }
}

for command in curl openssl tar sha256sum psql node; do
  require_cmd "$command"
done

BACKUP_HEALTH_FILE="${BACKUP_HEALTH_FILE:-/app/ops-logs/backup-health.state}"
TMP_DIR=""
DATABASE_CREATED=false
CURRENT_STAGE=unknown

log() {
  printf '%s restore-drill: %s\n' "$(date -Is)" "$*"
}

drill_health_set() {
  local key="$1" value="${2:-}"
  case "$key" in
    drill_last_result)
      case "$value" in success|failed|skipped) ;; *) return 1 ;; esac
      ;;
    drill_success_at)
      [[ "$value" =~ ^[0-9]+$ ]] || return 1
      ;;
    drill_last_stage|drill_last_error_stage)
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

cleanup() {
  local exit_code=$?
  set +e

  if [ "$DATABASE_CREATED" = true ]; then
    restore_drill_assert_database "$RESTORE_DRILL_DATABASE" &&
      psql_admin -c "DROP DATABASE IF EXISTS predikta_restore_drill;" >/dev/null 2>&1
  fi
  [ -z "$TMP_DIR" ] || rm -rf "$TMP_DIR"

  if [ "$exit_code" -eq 0 ]; then
    drill_health_set drill_success_at "$(date +%s)"
    drill_health_set drill_last_result success
  else
    drill_health_set drill_last_result failed
    drill_health_set drill_last_error_stage "$(restore_drill_stage "$CURRENT_STAGE")"
    log "restore drill nieudany (etap=$(restore_drill_stage "$CURRENT_STAGE"))"
  fi
  drill_health_set drill_last_stage cleanup
  return "$exit_code"
}
trap cleanup EXIT INT TERM

# Task 5 may call this once its trusted backend endpoint and credentials exist.
report_http_when_available() {
  [ -n "${JWT:-}" ] && [ -n "${ANON_KEY:-}" ] && [ -n "${RESTORE_DRILL_REPORT_ENDPOINT:-}" ] || return 0
  curl -fsS --max-time 15 -X POST "$RESTORE_DRILL_REPORT_ENDPOINT" \
    -H "Authorization: Bearer ${JWT}" \
    -H "apikey: ${ANON_KEY}" \
    -H "Content-Type: application/json" \
    -d "{\"result\":\"$(restore_drill_stage "$CURRENT_STAGE")\"}" >/dev/null 2>&1 || true
}

TMP_DIR="$(mktemp -d)"
ARCHIVE_PATH="$TMP_DIR/backup.tar.gz.enc"
DECRYPTED_ARCHIVE_PATH="$TMP_DIR/backup.tar.gz"
RESTORE_DIR="$TMP_DIR/restore"
CHECKSUM_ENTRIES="$TMP_DIR/checksum-entries"
mkdir -p "$RESTORE_DIR"

BACKUP_DECRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-${BACKUP_SIGNING_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"
BACKUP_VERIFICATION_KEY="${BACKUP_SIGNING_KEY:-${BACKUP_ENCRYPTION_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"
[ -n "$BACKUP_DECRYPTION_KEY" ] && [ -n "$BACKUP_VERIFICATION_KEY" ] || exit 1

CURRENT_STAGE=download
LATEST_KEY="$(node "${SCRIPT_DIR}/s3-backup-sync.mjs" --latest-key)"
[ -n "$LATEST_KEY" ] || exit 1
node "${SCRIPT_DIR}/s3-backup-sync.mjs" --download "$LATEST_KEY" --out "$ARCHIVE_PATH" >/dev/null

CURRENT_STAGE=decrypt
BACKUP_ENCRYPTION_KEY="$BACKUP_DECRYPTION_KEY" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -pass env:BACKUP_ENCRYPTION_KEY \
  -in "$ARCHIVE_PATH" \
  -out "$DECRYPTED_ARCHIVE_PATH"
tar -xzf "$DECRYPTED_ARCHIVE_PATH" -C "$RESTORE_DIR"

for required_file in signature.json checksums.json roles.sql schema.sql data.sql; do
  [ -f "$RESTORE_DIR/$required_file" ] || exit 1
done

CURRENT_STAGE=signature
RESTORE_DRILL_DIRECTORY="$RESTORE_DIR" RESTORE_DRILL_VERIFICATION_KEY="$BACKUP_VERIFICATION_KEY" node --input-type=module - <<'NODE'
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const directory = process.env.RESTORE_DRILL_DIRECTORY;
const checksums = readFileSync(join(directory, "checksums.json"), "utf8");
const signature = JSON.parse(readFileSync(join(directory, "signature.json"), "utf8"));
const expected = createHmac("sha256", process.env.RESTORE_DRILL_VERIFICATION_KEY).update(checksums).digest("hex");
const actual = typeof signature.hmac_sha256 === "string" ? signature.hmac_sha256 : "";
if (
  signature.algorithm !== "hmac-sha256" ||
  signature.signed_file !== "checksums.json" ||
  !/^[a-f0-9]{64}$/i.test(actual) ||
  !timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(actual, "hex"))
) {
  process.exit(1);
}
NODE

CURRENT_STAGE=checksums
node --input-type=module - "$RESTORE_DIR/checksums.json" > "$CHECKSUM_ENTRIES" <<'NODE'
import { readFileSync } from "node:fs";

const checksums = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (!Array.isArray(checksums.files) || checksums.files.length === 0) process.exit(1);
for (const entry of checksums.files) {
  if (
    !entry ||
    typeof entry.path !== "string" ||
    typeof entry.sha256 !== "string" ||
    !/^[a-zA-Z0-9._/-]+$/.test(entry.path) ||
    entry.path.startsWith("/") ||
    entry.path.split("/").includes("..") ||
    !/^[a-f0-9]{64}$/i.test(entry.sha256)
  ) process.exit(1);
  process.stdout.write(`${entry.sha256}\t${entry.path}\n`);
}
NODE
while IFS=$'\t' read -r expected_checksum relative_path; do
  actual_checksum="$(sha256sum "$RESTORE_DIR/$relative_path")"
  [ "${actual_checksum%% *}" = "$expected_checksum" ] || exit 1
done < "$CHECKSUM_ENTRIES"

restore_drill_assert_database "$RESTORE_DRILL_DATABASE"
psql_admin -c "DROP DATABASE IF EXISTS predikta_restore_drill;" >/dev/null
psql_admin -c "CREATE DATABASE predikta_restore_drill;" >/dev/null
DATABASE_CREATED=true

CURRENT_STAGE=schema
psql_scratch < "$RESTORE_DIR/roles.sql" >/dev/null
psql_scratch < "$RESTORE_DIR/schema.sql" >/dev/null

CURRENT_STAGE=data
psql_scratch < "$RESTORE_DIR/data.sql" >/dev/null

CURRENT_STAGE=verify
for schema in public auth storage _realtime; do
  psql_scratch -tAc "SELECT 1 FROM pg_namespace WHERE nspname = '$schema';" | grep -qx 1
done
for table in draw_results draw_result_tiers profiles draw_games; do
  psql_scratch -tAc "SELECT 1 FROM pg_class WHERE relname = '$table' AND relkind IN ('r', 'p');" | grep -qx 1
done

log "restore drill zakończony"
