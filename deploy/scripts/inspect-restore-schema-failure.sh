#!/usr/bin/env bash
# Inspect only the first schema.sql restore error without disclosing backup contents.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/lib/restore-drill-guards.sh"

TMP_DIR=""
DATABASE_CREATED=false
INSPECT_SCHEMA_RESTORE_DRILL_HOST="restore-drill-db"

inspect_schema_require_confirmation() {
  [ "$#" -eq 1 ] && [ "${1:-}" = "--confirm-scratch" ]
}

inspect_schema_assert_scratch() {
  restore_drill_assert_database "${1:-}"
}

inspect_schema_assert_isolated() {
  [ "${POSTGRES_HOST:-}" = "$INSPECT_SCHEMA_RESTORE_DRILL_HOST" ] || return 1
  [ "${RESTORE_DRILL_ISOLATED_CONTAINER:-false}" = "true" ] || return 1
  [ -f "/.dockerenv" ] || return 1
}

inspect_schema_require_cmd() {
  command -v "$1" >/dev/null 2>&1
}

inspect_schema_psql_admin() {
  inspect_schema_assert_scratch "$RESTORE_DRILL_DATABASE"
  PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}" \
    psql -h "$POSTGRES_HOST" -p "${POSTGRES_PORT:-5432}" -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"
}

inspect_schema_psql_scratch() {
  inspect_schema_assert_scratch "$RESTORE_DRILL_DATABASE"
  PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}" \
    psql -h "$POSTGRES_HOST" -p "${POSTGRES_PORT:-5432}" -U postgres -d predikta_restore_drill -v ON_ERROR_STOP=1 "$@"
}

inspect_schema_extract_archive() {
  tar --extract --gzip --file "$1" --directory "$2" --no-same-owner --no-same-permissions --numeric-owner
}

inspect_schema_statement_kind() {
  local sql_file="$1" psql_line="$2" source_line keyword
  [[ "$psql_line" =~ ^[1-9][0-9]*$ ]] || {
    printf '%s\n' OTHER
    return
  }

  source_line="$(sed -n "${psql_line}p" -- "$sql_file")" || source_line=""
  if [[ "$source_line" =~ ^[[:space:]]*([[:alpha:]]+) ]]; then
    keyword="${BASH_REMATCH[1]^^}"
  else
    keyword=OTHER
  fi

  case "$keyword" in
    DROP|CREATE|ALTER|SET|COMMENT|GRANT|REVOKE) printf '%s\n' "$keyword" ;;
    *) printf '%s\n' OTHER ;;
  esac
}

inspect_schema_diagnostic() {
  local psql_exit="$1" stderr_file="$2" sql_file="$3" stderr_line sqlstate=UNKNOWN psql_line=UNKNOWN statement_kind=OTHER
  while IFS= read -r stderr_line; do
    if [[ "$stderr_line" =~ :([1-9][0-9]*):\ ERROR:\ +([0-9A-Z]{5}): ]]; then
      psql_line="${BASH_REMATCH[1]}"
      sqlstate="${BASH_REMATCH[2]}"
      break
    fi
    if [[ "$stderr_line" =~ :([1-9][0-9]*):\ ERROR: ]]; then
      psql_line="${BASH_REMATCH[1]}"
      break
    fi
    if [[ "$stderr_line" =~ ^ERROR:\ +([0-9A-Z]{5}): ]]; then
      sqlstate="${BASH_REMATCH[1]}"
      break
    fi
  done < "$stderr_file"

  if [ "$psql_line" != UNKNOWN ]; then
    statement_kind="$(inspect_schema_statement_kind "$sql_file" "$psql_line")"
  fi
  printf 'psql_exit=%s sqlstate=%s line=%s statement_kind=%s\n' "$psql_exit" "$sqlstate" "$psql_line" "$statement_kind"
}

main() {
  if ! inspect_schema_require_confirmation "$@"; then
    printf '%s\n' 'usage: inspect-restore-schema-failure.sh --confirm-scratch' >&2
    return 2
  fi
  inspect_schema_assert_isolated || return 1
  for command in node openssl tar psql sed; do
    inspect_schema_require_cmd "$command" || return 1
  done

  trap cleanup EXIT
  umask 077
  TMP_DIR="$(mktemp -d)"
  local archive_key archive_path decrypted_archive restore_dir tool_log psql_stderr psql_exit=0
  archive_path="$TMP_DIR/backup.tar.gz.enc"
  decrypted_archive="$TMP_DIR/backup.tar.gz"
  restore_dir="$TMP_DIR/restore"
  tool_log="$TMP_DIR/tool.log"
  psql_stderr="$TMP_DIR/psql.stderr"
  mkdir -p "$restore_dir"

  local backup_decryption_key="${BACKUP_ENCRYPTION_KEY:-${BACKUP_SIGNING_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"
  local backup_verification_key="${BACKUP_SIGNING_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}"
  local max_archive_bytes="${RESTORE_DRILL_MAX_ARCHIVE_BYTES:-10737418240}"
  local max_decompressed_bytes="${RESTORE_DRILL_MAX_DECOMPRESSED_BYTES:-21474836480}"
  local max_archive_files="${RESTORE_DRILL_MAX_ARCHIVE_FILES:-4096}"
  local max_backup_age_seconds="${RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS:-604800}"
  [ -n "$backup_decryption_key" ] && [ -n "$backup_verification_key" ] || return 1
  [[ "$max_archive_bytes" =~ ^[1-9][0-9]*$ ]] || return 1
  [[ "$max_decompressed_bytes" =~ ^[1-9][0-9]*$ ]] || return 1
  [[ "$max_archive_files" =~ ^[1-9][0-9]*$ ]] || return 1
  [[ "$max_backup_age_seconds" =~ ^[1-9][0-9]*$ ]] || return 1

  if ! archive_key="$(node "${SCRIPT_DIR}/s3-backup-sync.mjs" --latest-key 2>"$tool_log")"; then
    return 1
  fi
  [[ "$archive_key" =~ ^[^[:cntrl:]]+$ ]] || return 1
  node "${SCRIPT_DIR}/s3-backup-sync.mjs" --download "$archive_key" --out "$archive_path" --max-bytes "$max_archive_bytes" >"$tool_log" 2>&1
  BACKUP_ENCRYPTION_KEY="$backup_decryption_key" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
    -pass env:BACKUP_ENCRYPTION_KEY -in "$archive_path" -out "$decrypted_archive" >"$tool_log" 2>&1
  restore_drill_validate_archive "$decrypted_archive" "$max_decompressed_bytes" "$max_archive_files" >"$tool_log" 2>&1
  inspect_schema_extract_archive "$decrypted_archive" "$restore_dir" >"$tool_log" 2>&1
  restore_drill_require_backup_files "$restore_dir" >"$tool_log" 2>&1
  restore_drill_validate_signature "$restore_dir" "$backup_verification_key" >"$tool_log" 2>&1
  restore_drill_validate_restore_payload "$restore_dir" >"$tool_log" 2>&1
  restore_drill_validate_manifest "$restore_dir" "$max_backup_age_seconds" >"$tool_log" 2>&1
  restore_drill_validate_migration_history "$restore_dir" "$max_archive_files" >"$tool_log" 2>&1

  inspect_schema_assert_scratch "$RESTORE_DRILL_DATABASE"
  inspect_schema_psql_admin -c 'CREATE DATABASE predikta_restore_drill;' >"$tool_log" 2>&1
  DATABASE_CREATED=true

  inspect_schema_psql_scratch -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f "$restore_dir/schema.sql" >"$tool_log" 2>"$psql_stderr" || psql_exit=$?
  if [ "$psql_exit" -ne 0 ]; then
    inspect_schema_diagnostic "$psql_exit" "$psql_stderr" "$restore_dir/schema.sql"
    return "$psql_exit"
  fi
}

cleanup() {
  if [ "$DATABASE_CREATED" = true ]; then
    inspect_schema_psql_admin -c 'DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);' >/dev/null 2>&1 || true
  fi
  if [ -n "$TMP_DIR" ]; then
    rm -rf -- "$TMP_DIR"
  fi
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  main "$@"
fi
