#!/usr/bin/env bash
# Controlled restore drill: restores an authenticated backup only into scratch.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/lib/backup-health.sh"
source "${SCRIPT_DIR}/lib/restore-drill-guards.sh"

BACKUP_HEALTH_FILE="${BACKUP_HEALTH_FILE:-/app/ops-logs/backup-health.state}"
TMP_DIR=""
DATABASE_CREATED=false
CLEANUP_RAN=false
CURRENT_STAGE=unknown
LATEST_KEY=""
STARTED_AT=0
STARTED_AT_MS=0
REPORT_ENABLED=false
SCHEDULED_CHILD=""
SCHEDULED_SLEEP=""
RESTORE_DRILL_HOST="restore-drill-db"
readonly RESTORE_DRILL_HOST

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    printf 'Brak wymaganej komendy: %s\n' "$1" >&2
    exit 1
  }
}

log() {
  printf '%s restore-drill: %s\n' "$(date -Is)" "$*"
}

restore_drill_assert_host() {
  if [ "${POSTGRES_HOST:-restore-drill-db}" != "$RESTORE_DRILL_HOST" ]; then
    printf '%s\n' 'restore drill requires POSTGRES_HOST=restore-drill-db' >&2
    return 1
  fi
}

drill_health_set() {
  local key="$1" value="${2:-}"
  case "$key" in
    drill_last_result|drill_cleanup_last_result|drill_audit_last_result)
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
  restore_drill_assert_host
  PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}" \
    psql -h "${POSTGRES_HOST:-restore-drill-db}" -p "${POSTGRES_PORT:-5432}" -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"
}

psql_scratch() {
  restore_drill_assert_database "$RESTORE_DRILL_DATABASE"
  restore_drill_assert_host
  PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}" \
    psql -h "${POSTGRES_HOST:-restore-drill-db}" -p "${POSTGRES_PORT:-5432}" -U postgres -d predikta_restore_drill -v ON_ERROR_STOP=1 "$@"
}

restore_drill_store_diagnostic() {
  local diagnostic="$1" diagnostic_file tmp
  diagnostic_file="${BACKUP_HEALTH_FILE}.legacy-restore-diagnostic"
  (
    umask 077
    mkdir -p "$(dirname "$diagnostic_file")" || exit 1
    tmp="$(mktemp "${diagnostic_file}.tmp.XXXXXX")" || exit 1
    trap 'rm -f "$tmp"' EXIT
    printf '%s\n' "$diagnostic" > "$tmp" || exit 1
    chmod 600 "$tmp" || exit 1
    mv "$tmp" "$diagnostic_file" || exit 1
    chmod 600 "$diagnostic_file" || exit 1
    tmp=""
    trap - EXIT
  )
}

restore_drill_statement_kind() {
  local sql_file="$1" psql_line="$2" source_line keyword
  [ "$(basename "$sql_file")" = "schema.sql" ] || return 0
  [[ "$psql_line" =~ ^[1-9][0-9]*$ ]] || return 0

  source_line="$(sed -n "${psql_line}p" -- "$sql_file")" || return 0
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

restore_drill_sql_diagnostic() {
  local stage="$1" stderr_file="$2" sql_file="$3" parser_output allow_clean_errors=false sqlstate="" psql_line="" statement_kind="" diagnostic
  if [ "$(restore_drill_stage "$stage")" = schema ]; then
    allow_clean_errors=true
  fi
  if ! parser_output="$(restore_drill_inspect_sql_errors "$sql_file" "$stderr_file" "$allow_clean_errors" false diagnostic)"; then
    parser_output=""
  fi

  if [[ "$parser_output" =~ (^|[[:space:]])sqlstate=([0-9A-Z]{5})($|[[:space:]]) ]]; then
    sqlstate="${BASH_REMATCH[2]}"
  fi
  if [[ "$parser_output" =~ (^|[[:space:]])psql_line=([1-9][0-9]*)($|[[:space:]]) ]]; then
    psql_line="${BASH_REMATCH[2]}"
  fi

  diagnostic="stage=$(restore_drill_stage "$stage")"
  [ -z "$sqlstate" ] || diagnostic+=" sqlstate=$sqlstate"
  if [ -n "$psql_line" ]; then
    diagnostic+=" psql_line=$psql_line"
    statement_kind="$(restore_drill_statement_kind "$sql_file" "$psql_line")"
    [ -z "$statement_kind" ] || diagnostic+=" statement_kind=$statement_kind"
  fi
  printf '%s message=redacted\n' "$diagnostic"
}

restore_drill_inspect_sql_errors() {
  local sql_file="$1" stderr_file="$2" allow_clean_errors="$3" require_clean_errors="${4:-false}" mode="${5:-allow}"
  RESTORE_DRILL_SQL_FILE="$sql_file" RESTORE_DRILL_SQL_STDERR="$stderr_file" RESTORE_DRILL_ALLOW_CLEAN_ERRORS="$allow_clean_errors" RESTORE_DRILL_REQUIRE_CLEAN_ERRORS="$require_clean_errors" RESTORE_DRILL_SQL_ERROR_MODE="$mode" node --input-type=module - <<'NODE'
import { readFileSync } from "node:fs";

const sql = readFileSync(process.env.RESTORE_DRILL_SQL_FILE, "utf8");
const stderr = readFileSync(process.env.RESTORE_DRILL_SQL_STDERR, "utf8");
const diagnosticMode = process.env.RESTORE_DRILL_SQL_ERROR_MODE === "diagnostic";
const statements = [];
let start = 1;
let startOffset = 0;
let line = 1;
let state = "normal";
let dollarTag = "";

for (let index = 0; index < sql.length; index += 1) {
  const character = sql[index];
  const next = sql[index + 1];

  if (state === "line-comment") {
    if (character === "\n") state = "normal";
  } else if (state === "block-comment") {
    if (character === "*" && next === "/") {
      state = "normal";
      index += 1;
    }
  } else if (state === "single-quote") {
    if (character === "'" && next === "'") {
      index += 1;
    } else if (character === "'") {
      state = "normal";
    }
  } else if (state === "double-quote") {
    if (character === '"' && next === '"') {
      index += 1;
    } else if (character === '"') {
      state = "normal";
    }
  } else if (state === "dollar-quote") {
    if (sql.startsWith(dollarTag, index)) {
      state = "normal";
      index += dollarTag.length - 1;
    }
  } else if (character === "-" && next === "-") {
    state = "line-comment";
    index += 1;
  } else if (character === "/" && next === "*") {
    state = "block-comment";
    index += 1;
  } else if (character === "'") {
    state = "single-quote";
  } else if (character === '"') {
    state = "double-quote";
  } else if (character === "$") {
    const tag = sql.slice(index).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/)?.[0];
    if (tag) {
      dollarTag = tag;
      state = "dollar-quote";
      index += tag.length - 1;
    }
  } else if (character === ";") {
    statements.push({ start, end: line, text: sql.slice(startOffset, index + 1) });
    const nextLineEnd = sql.indexOf("\n", index + 1);
    const remainingOnLine = sql.slice(index + 1, nextLineEnd === -1 ? sql.length : nextLineEnd).replace(/--.*$/, "").trim();
    start = remainingOnLine ? line : line + 1;
    startOffset = index + 1;
  }

  if (character === "\n") line += 1;
}

const diagnosticErrors = [];
for (const diagnosticLine of stderr.split("\n")) {
  const match = diagnosticLine.match(/:([1-9][0-9]*): ERROR:\s+([0-9A-Z]{5}):/);
  if (match) {
    diagnosticErrors.push({ line: Number(match[1]), sqlstate: match[2] });
  } else if (diagnosticLine.includes("ERROR:")) {
    diagnosticErrors.push({});
  }
}

if (diagnosticErrors.length === 0) {
  process.exit(process.env.RESTORE_DRILL_REQUIRE_CLEAN_ERRORS === "true" ? 1 : 0);
}

// A fresh scratch restore only tolerates the confirmed pg_dump --clean schema miss.
const allowedSqlstates = new Set(["3F000", "42P01"]);
for (const error of diagnosticErrors) {
  const candidates = typeof error.line === "number"
    ? statements.filter((candidate) => error.line >= candidate.start && error.line <= candidate.end)
    : [];
  const [statement] = candidates;
  const command = statement?.text
    ?.replace(/^(?:\s|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, "")
    .trimStart();
  const allowed =
    process.env.RESTORE_DRILL_ALLOW_CLEAN_ERRORS === "true" &&
    candidates.length === 1 &&
    allowedSqlstates.has(error.sqlstate) &&
    /^DROP\s+/i.test(command ?? "");

  if (!allowed) {
    if (diagnosticMode) {
      const fields = [];
      if (error.sqlstate) fields.push(`sqlstate=${error.sqlstate}`);
      if (error.line) fields.push(`psql_line=${error.line}`);
      process.stdout.write(fields.join(" "));
      process.exit(0);
    }
    process.exit(1);
  }
}
NODE
}

restore_drill_clean_sql_errors_are_allowed() {
  local sql_file="$1" stderr_file="$2" allow_clean_errors="$3" require_clean_errors="${4:-false}"
  restore_drill_inspect_sql_errors "$sql_file" "$stderr_file" "$allow_clean_errors" "$require_clean_errors" allow
}

restore_drill_run_sql() {
  local stage="$1" sql_file="$2" stderr_file diagnostic psql_exit=0
  CURRENT_STAGE="$(restore_drill_stage "$stage")"
  stderr_file="$(mktemp "$TMP_DIR/psql-stderr.XXXXXX")"
  if [ "$CURRENT_STAGE" = data ]; then
    psql_scratch -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f "$sql_file" >/dev/null 2> "$stderr_file" || psql_exit=$?
  else
    psql_scratch -v ON_ERROR_STOP=0 -v VERBOSITY=verbose -f "$sql_file" >/dev/null 2> "$stderr_file" || psql_exit=$?
  fi

  if restore_drill_clean_sql_errors_are_allowed \
    "$sql_file" "$stderr_file" "$([ "$CURRENT_STAGE" = schema ] && printf true || printf false)" \
    "$([ "$psql_exit" -ne 0 ] && printf true || printf false)"; then
    rm -f "$stderr_file"
    return 0
  fi

  diagnostic="$(restore_drill_sql_diagnostic "$CURRENT_STAGE" "$stderr_file" "$sql_file")"
  rm -f "$stderr_file"
  restore_drill_store_diagnostic "$diagnostic" || true
  log "restore drill SQL failed ($diagnostic)"
  return 1
}

restore_drill_validate_schedule() {
  local day="$1" hour="$2" minute="$3" timezone="$4"
  [[ "$day" =~ ^(0?[1-9]|1[0-9]|2[0-8])$ ]] || return 1
  [[ "$hour" =~ ^([01][0-9]|2[0-3])$ ]] || return 1
  [[ "$minute" =~ ^[0-5][0-9]$ ]] || return 1
  [[ "$timezone" =~ ^[A-Za-z0-9_+/-]+$ ]] && [ -f "/usr/share/zoneinfo/$timezone" ]
}

sleep_until_next_run() {
  local day="$1" hour="$2" minute="$3" timezone="$4" now target exit_code
  now="$(date +%s)"
  target="$(TZ="$timezone" date -d "$(TZ="$timezone" date +%Y-%m)-${day} ${hour}:${minute}" +%s 2>/dev/null || printf '%s' 0)"
  if [ "$target" -le "$now" ]; then
    target="$(TZ="$timezone" date -d "$(TZ="$timezone" date -d 'next month' +%Y-%m)-${day} ${hour}:${minute}" +%s 2>/dev/null || printf '%s' 0)"
  fi
  [ "$target" -gt "$now" ] || return 1
  sleep $((target - now)) &
  SCHEDULED_SLEEP="$!"
  if wait "$SCHEDULED_SLEEP"; then
    exit_code=0
  else
    exit_code=$?
  fi
  SCHEDULED_SLEEP=""
  return "$exit_code"
}

prepare_report_credentials() {
  [ -n "${RESTORE_DRILL_REPORT_TOKEN:-}" ] || return 1
  REPORT_ENABLED=true
}

report_http() {
  local result="$1" stage="$2" duration="$3" archive_key="$4" endpoint payload
  [ "$REPORT_ENABLED" = true ] || return 1
  [ -n "${RESTORE_DRILL_REPORT_TOKEN:-}" ] || return 1
  endpoint="${BASE_API_URL:-http://admincore-api:8787}/api/backups/drills/report"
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
    -H "X-Restore-Drill-Token: ${RESTORE_DRILL_REPORT_TOKEN}" \
    -H "Content-Type: application/json" \
    -d "$payload" >/dev/null 2>&1
}

cleanup() {
  local primary_exit_code="${1:-$?}" cleanup_failed=false audit_failed=false report_result report_stage now duration
  [ "$CLEANUP_RAN" = false ] || return 0
  CLEANUP_RAN=true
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
  fi
  drill_health_set drill_last_stage cleanup

  now="$(date +%s%3N)"
  duration=0
  if [[ "$STARTED_AT_MS" =~ ^[1-9][0-9]*$ ]] && [ "$now" -ge "$STARTED_AT_MS" ]; then
    duration=$((10#$now - 10#$STARTED_AT_MS))
  fi
  if ! report_http "$report_result" "$report_stage" "$duration" "$LATEST_KEY"; then
    audit_failed=true
    drill_health_set drill_audit_last_result failed
    drill_health_set drill_last_result failed
    if [ "$primary_exit_code" -eq 0 ]; then
      drill_health_set drill_last_error_stage unknown
    fi
    log "restore drill nieudany (etap=unknown)"
  else
    drill_health_set drill_audit_last_result success
    if [ "$report_result" = succeeded ]; then
      drill_health_set drill_success_at "$(date +%s)"
      drill_health_set drill_last_result success
    fi
  fi

  # Cleanup or audit failures never replace a pre-existing restore failure.
  if [ "$primary_exit_code" -ne 0 ]; then
    return "$primary_exit_code"
  fi
  [ "$cleanup_failed" = false ] && [ "$audit_failed" = false ] || return 1
}

on_exit() {
  local primary_exit_code="$?" cleanup_exit_code
  trap - EXIT

  if cleanup "$primary_exit_code"; then
    cleanup_exit_code=0
  else
    cleanup_exit_code=$?
  fi

  if [ "$primary_exit_code" -ne 0 ]; then
    return "$primary_exit_code"
  fi
  return "$cleanup_exit_code"
}

handle_signal() {
  trap - INT TERM
  exit "$1"
}

run_scheduled_restore() {
  setsid bash "$0" --run-once &
  SCHEDULED_CHILD="$!"
  wait "$SCHEDULED_CHILD"
  local exit_code=$?
  SCHEDULED_CHILD=""
  return "$exit_code"
}

handle_scheduler_signal() {
  local exit_code="$1"
  if [ -n "$SCHEDULED_SLEEP" ]; then
    kill -TERM "$SCHEDULED_SLEEP" 2>/dev/null || true
    wait "$SCHEDULED_SLEEP" || true
    SCHEDULED_SLEEP=""
  fi
  if [ -n "$SCHEDULED_CHILD" ]; then
    kill -TERM -- "-$SCHEDULED_CHILD" 2>/dev/null || true
    wait "$SCHEDULED_CHILD" || true
  fi
  exit "$exit_code"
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

run_restore() {
  for command in curl openssl tar sha256sum psql node python3 stat; do
    require_cmd "$command"
  done
  restore_drill_assert_host
  CLEANUP_RAN=false
  DATABASE_CREATED=false
  CURRENT_STAGE=unknown
  LATEST_KEY=""
  STARTED_AT=0
  STARTED_AT_MS=0
  REPORT_ENABLED=false
  trap on_exit EXIT
  trap 'handle_signal 130' INT
  trap 'handle_signal 143' TERM
  TMP_DIR="$(mktemp -d)"
  rm -f "${BACKUP_HEALTH_FILE}.legacy-restore-diagnostic"
  ARCHIVE_PATH="$TMP_DIR/backup.tar.gz.enc"
  DECRYPTED_ARCHIVE_PATH="$TMP_DIR/backup.tar.gz"
  RESTORE_DIR="$TMP_DIR/restore"
  mkdir -p "$RESTORE_DIR"

  if ! prepare_report_credentials; then
    drill_health_set drill_audit_last_result failed
    return 1
  fi
  BACKUP_DECRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-${BACKUP_SIGNING_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"
  BACKUP_VERIFICATION_KEY="${BACKUP_SIGNING_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}"
  [ -n "$BACKUP_DECRYPTION_KEY" ] && [ -n "$BACKUP_VERIFICATION_KEY" ] || return 1
  RESTORE_DRILL_MAX_ARCHIVE_BYTES="${RESTORE_DRILL_MAX_ARCHIVE_BYTES:-10737418240}"
  RESTORE_DRILL_MAX_DECOMPRESSED_BYTES="${RESTORE_DRILL_MAX_DECOMPRESSED_BYTES:-21474836480}"
  RESTORE_DRILL_MAX_ARCHIVE_FILES="${RESTORE_DRILL_MAX_ARCHIVE_FILES:-4096}"
  RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS="${RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS:-604800}"
  [[ "$RESTORE_DRILL_MAX_ARCHIVE_BYTES" =~ ^[1-9][0-9]*$ ]] || return 1
  [[ "$RESTORE_DRILL_MAX_DECOMPRESSED_BYTES" =~ ^[1-9][0-9]*$ ]] || return 1
  [[ "$RESTORE_DRILL_MAX_ARCHIVE_FILES" =~ ^[1-9][0-9]*$ ]] || return 1
  [[ "$RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS" =~ ^[1-9][0-9]*$ ]] || return 1

  STARTED_AT="$(date +%s)"
  STARTED_AT_MS="$(date +%s%3N)"
  drill_health_set drill_last_attempt_at "$STARTED_AT"
  CURRENT_STAGE=preflight
  [ -r /app/backup-archive-crypto.js ] || {
    log 'brak wymaganego /app/backup-archive-crypto.js; obraz admincore-api wymaga przebudowy'
    return 1
  }
  CURRENT_STAGE=download
  LATEST_KEY="$(node "${SCRIPT_DIR}/s3-backup-sync.mjs" --latest-key 2>/dev/null)"
  [ -n "$LATEST_KEY" ] || return 1
  node "${SCRIPT_DIR}/s3-backup-sync.mjs" --download "$LATEST_KEY" --out "$ARCHIVE_PATH" --max-bytes "$RESTORE_DRILL_MAX_ARCHIVE_BYTES" >/dev/null 2>&1
  [ "$(stat -c %s "$ARCHIVE_PATH")" -le "$RESTORE_DRILL_MAX_ARCHIVE_BYTES" ] || return 1

  CURRENT_STAGE=decrypt
  BACKUP_ENCRYPTION_KEY="$BACKUP_DECRYPTION_KEY" node /app/backup-archive-crypto.js decrypt "$ARCHIVE_PATH" "$DECRYPTED_ARCHIVE_PATH" >/dev/null 2>&1
  restore_drill_validate_archive "$DECRYPTED_ARCHIVE_PATH" "$RESTORE_DRILL_MAX_DECOMPRESSED_BYTES" "$RESTORE_DRILL_MAX_ARCHIVE_FILES"
  tar --extract --gzip --file "$DECRYPTED_ARCHIVE_PATH" --directory "$RESTORE_DIR" --no-same-owner --no-same-permissions --numeric-owner >/dev/null 2>&1
  restore_drill_require_backup_files "$RESTORE_DIR"
  CURRENT_STAGE=signature
  restore_drill_validate_signature "$RESTORE_DIR" "$BACKUP_VERIFICATION_KEY" >/dev/null 2>&1
  CURRENT_STAGE=checksums
  restore_drill_validate_restore_payload "$RESTORE_DIR" >/dev/null 2>&1
  restore_drill_validate_manifest "$RESTORE_DIR" "$RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS" >/dev/null 2>&1
  restore_drill_validate_migration_history "$RESTORE_DIR" "$RESTORE_DRILL_MAX_ARCHIVE_FILES" >/dev/null 2>&1

  restore_drill_assert_database "$RESTORE_DRILL_DATABASE"
  psql_admin -c "DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);" >/dev/null
  psql_admin -c "CREATE DATABASE predikta_restore_drill;" >/dev/null
  DATABASE_CREATED=true
  restore_drill_run_sql schema "$RESTORE_DIR/schema.sql"
  restore_drill_run_sql data "$RESTORE_DIR/data.sql"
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

main() {
  if [ "${RESTORE_DRILL_ENABLED:-false}" != "true" ]; then
    trap 'exit 0' INT TERM
    while true; do sleep 86400 & wait "$!"; done
  fi
  if [ "${1:-}" = "--run-once" ]; then
    run_restore
    return
  fi
  if [ "${RESTORE_DRILL_ONCE:-false}" = "true" ]; then
    require_cmd setsid
    trap 'handle_scheduler_signal 130' INT
    trap 'handle_scheduler_signal 143' TERM
    run_scheduled_restore
    return
  fi
  local day="${RESTORE_DRILL_DAY:-01}" hour="${RESTORE_DRILL_HOUR:-04}" minute="${RESTORE_DRILL_MINUTE:-00}" timezone="${RESTORE_DRILL_CRON_TZ:-Europe/Warsaw}"
  restore_drill_validate_schedule "$day" "$hour" "$minute" "$timezone" || return 1
  require_cmd setsid
  trap 'handle_scheduler_signal 130' INT
  trap 'handle_scheduler_signal 143' TERM
  while true; do
    sleep_until_next_run "$day" "$hour" "$minute" "$timezone" || return 1
    run_scheduled_restore || true
  done
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  main "$@"
fi
