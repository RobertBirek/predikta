#!/usr/bin/env bash
# Restores only an authenticated custom dump into the isolated scratch cluster.
set -euo pipefail

readonly RESTORE_DRILL_HOST="restore-drill-db"
readonly RESTORE_DRILL_CONTROL_DATABASE="postgres"
readonly RESTORE_DRILL_TARGET_DATABASE="predikta_restore_drill"
readonly RESTORE_DRILL_DB_USER="supabase_admin"
readonly PAYLOAD_DIRECTORY=/payload
readonly DUMP_PATH=/payload/database.dump
readonly MARKER_PATH=/payload/integrity.json
readonly EXPECTATIONS_PATH=/payload/verification-expectations.json
readonly PG_RESTORE_DIAGNOSTIC_PARSER=/app/deploy/scripts/lib/pg-restore-diagnostic-parser.mjs
readonly VERIFY_DIAGNOSTIC_PARSER=/app/deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs
readonly TECHNICAL_ACL_DIAGNOSTIC_PARSER=/app/deploy/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs
readonly TOC_FILTER_PATH=/app/deploy/scripts/lib/restore-drill-toc-filter.mjs
readonly BOOTSTRAP_PATH=/app/deploy/scripts/lib/restore-drill-bootstrap.sql
readonly TECHNICAL_ACL_PATH=/app/deploy/scripts/lib/restore-drill-technical-acl.sql
readonly VERIFIER_PATH=/app/deploy/scripts/lib/restore-drill-verify.sql
readonly TOC_MAX_BYTES=1048576
readonly TRUSTED_SQL_MAX_BYTES=1048576
readonly TRUSTED_SQL_EXPECTED_OWNER_UID=0
readonly TRUSTED_SQL_EXPECTED_OWNER_GID=0
readonly TRUSTED_SQL_MODE=644
readonly TECHNICAL_ACL_VERIFY_PATH="${TECHNICAL_ACL_PATH%/*}/restore-drill-technical-acl-verify.sql"
JWT_SHA256=""
JWT_EXPIRY=""
TOC_TEMP_DIR=""
TOC_LIST_PATH=""
TOC_PRE_LIST_PATH=""
TOC_ACL_LIST_PATH=""

fail() {
  printf 'stage=%s result=failed code=%s\n' "$1" "$2"
  exit 1
}

require_command() {
  command -v "$1" >/dev/null 2>&1 || fail "$2" command_missing
}

assert_connection_settings() {
  local stage="$1"
  [ "${POSTGRES_HOST:-}" = "$RESTORE_DRILL_HOST" ] || fail "$stage" wrong_host
  [[ "${POSTGRES_PORT:-}" =~ ^[1-9][0-9]*$ ]] || fail "$stage" wrong_port
  [ -n "${POSTGRES_PASSWORD:-}" ] || fail "$stage" missing_password
}

assert_control_connection() {
  local stage="$1"
  assert_connection_settings "$stage"

  PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
    --tuples-only --no-align \
    --command "SELECT current_database();" 2>/dev/null | grep -Fxq "$RESTORE_DRILL_CONTROL_DATABASE" ||
    fail "$stage" wrong_database

  PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
    --tuples-only --no-align \
    --command "SHOW predikta.restore_drill_run_id;" 2>/dev/null | grep -Fxq "$RESTORE_DRILL_RUN_ID" ||
    fail "$stage" wrong_run_marker
}

assert_target_connection() {
  local stage="$1"
  assert_connection_settings "$stage"

  PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_TARGET_DATABASE" \
    --tuples-only --no-align \
    --command "SELECT current_database();" 2>/dev/null | grep -Fxq "$RESTORE_DRILL_TARGET_DATABASE" ||
    fail "$stage" target_missing

  PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_TARGET_DATABASE" \
    --tuples-only --no-align \
    --command "SHOW predikta.restore_drill_run_id;" 2>/dev/null | grep -Fxq "$RESTORE_DRILL_RUN_ID" ||
    fail "$stage" wrong_run_marker
}

prepare_target_database() {
  local target_state
  target_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
    --tuples-only --no-align \
    --command "SELECT 1 FROM pg_database WHERE datname = 'predikta_restore_drill';" 2>/dev/null)" ||
    fail prepare target_check_failed
  [ -z "$target_state" ] || fail prepare target_exists

  PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
    --command "CREATE DATABASE predikta_restore_drill OWNER supabase_admin TEMPLATE template0;" >/dev/null 2>&1 ||
    fail prepare target_create_failed
}

ensure_scratch_realtime_role() {
  local role_state membership_state

  role_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
    --tuples-only --no-align \
    --command "SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls, rolconnlimit FROM pg_roles WHERE rolname = 'supabase_realtime_admin';" 2>/dev/null)" ||
    fail prepare realtime_role_check_failed

  if [ -z "$role_state" ]; then
    PGPASSWORD="$POSTGRES_PASSWORD" psql \
      --host "$RESTORE_DRILL_HOST" \
      --port "$POSTGRES_PORT" \
      --username "$RESTORE_DRILL_DB_USER" \
      --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
      --command "CREATE ROLE supabase_realtime_admin WITH NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1;" >/dev/null 2>&1 ||
      fail prepare realtime_role_create_failed
    role_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
      --host "$RESTORE_DRILL_HOST" \
      --port "$POSTGRES_PORT" \
      --username "$RESTORE_DRILL_DB_USER" \
      --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
      --tuples-only --no-align \
      --command "SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls, rolconnlimit FROM pg_roles WHERE rolname = 'supabase_realtime_admin';" 2>/dev/null)" ||
      fail prepare realtime_role_check_failed
  fi

  [ "$role_state" = "supabase_realtime_admin|f|f|f|f|f|f|f|-1" ] || fail prepare realtime_role_invalid

  PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
    --command "GRANT supabase_realtime_admin TO postgres;" >/dev/null 2>&1 ||
    fail prepare realtime_role_membership_grant_failed

  membership_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
    --tuples-only --no-align \
    --command "SELECT parent.rolname, member.rolname, membership.admin_option FROM pg_auth_members membership JOIN pg_roles parent ON parent.oid = membership.roleid JOIN pg_roles member ON member.oid = membership.member WHERE parent.rolname = 'supabase_realtime_admin' AND member.rolname = 'postgres';" 2>/dev/null)" ||
    fail prepare realtime_role_membership_check_failed
  [ "$membership_state" = "supabase_realtime_admin|postgres|f" ] || fail prepare realtime_role_membership_invalid
}

neutralize_scratch_read_only_role() {
  local role_state membership_state

  role_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" --tuples-only --no-align \
    --command "SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls, rolconnlimit FROM pg_roles WHERE rolname = 'supabase_read_only_user';" 2>/dev/null)" ||
    fail prepare read_only_role_check_failed

  if [ -z "$role_state" ]; then
    PGPASSWORD="$POSTGRES_PASSWORD" psql \
      --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" \
      --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
      --command "CREATE ROLE supabase_read_only_user WITH NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1;" >/dev/null 2>&1 ||
      fail prepare read_only_role_create_failed
    role_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
      --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" \
      --dbname "$RESTORE_DRILL_CONTROL_DATABASE" --tuples-only --no-align \
      --command "SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls, rolconnlimit FROM pg_roles WHERE rolname = 'supabase_read_only_user';" 2>/dev/null)" ||
      fail prepare read_only_role_check_failed
  fi

  [ -n "$role_state" ] || fail prepare read_only_role_missing_or_unsafe

  membership_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" --tuples-only --no-align \
    --command "SELECT count(*) FROM pg_auth_members membership JOIN pg_roles parent ON parent.oid = membership.roleid JOIN pg_roles member ON member.oid = membership.member WHERE (parent.rolname = 'supabase_read_only_user' OR member.rolname = 'supabase_read_only_user') AND parent.rolname <> 'pg_read_all_data';" 2>/dev/null)" ||
    fail prepare read_only_role_membership_check_failed
  [ "$membership_state" = "0" ] || fail prepare read_only_role_membership_unsafe

  PGPASSWORD="$POSTGRES_PASSWORD" psql --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
    --command "ALTER ROLE supabase_read_only_user NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1; REVOKE pg_read_all_data FROM supabase_read_only_user;" >/dev/null 2>&1 ||
    fail prepare read_only_role_neutralize_failed

  role_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" --tuples-only --no-align \
    --command "SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls, rolconnlimit FROM pg_roles WHERE rolname = 'supabase_read_only_user';" 2>/dev/null)" ||
    fail prepare read_only_role_check_failed
  [ "$role_state" = "supabase_read_only_user|f|f|f|f|f|f|f|-1" ] || fail prepare read_only_role_state_unsafe
  membership_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" --tuples-only --no-align \
    --command "SELECT count(*) FROM pg_auth_members membership JOIN pg_roles parent ON parent.oid = membership.roleid JOIN pg_roles member ON member.oid = membership.member WHERE parent.rolname = 'supabase_read_only_user' OR member.rolname = 'supabase_read_only_user';" 2>/dev/null)" ||
    fail prepare read_only_role_membership_check_failed
  [ "$membership_state" = "0" ] || fail prepare read_only_role_state_unsafe
}

normalize_scratch_storage_admin_role() {
  local role_state membership_state

  PGPASSWORD="$POSTGRES_PASSWORD" psql --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" --dbname "$RESTORE_DRILL_CONTROL_DATABASE" \
    --command "ALTER ROLE supabase_storage_admin NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1; REVOKE authenticator FROM supabase_storage_admin;" >/dev/null 2>&1 ||
    fail prepare storage_admin_role_normalize_failed

  role_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" --tuples-only --no-align \
    --command "SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls, rolconnlimit FROM pg_roles WHERE rolname = 'supabase_storage_admin';" 2>/dev/null)" ||
    fail prepare storage_admin_role_check_failed
  [ "$role_state" = "supabase_storage_admin|f|f|f|f|f|f|f|-1" ] || fail prepare storage_admin_role_state_unsafe

  membership_state="$(PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_CONTROL_DATABASE" --tuples-only --no-align \
    --command "SELECT count(*) FROM pg_auth_members membership JOIN pg_roles parent ON parent.oid = membership.roleid JOIN pg_roles member ON member.oid = membership.member WHERE parent.rolname = 'authenticator' AND member.rolname = 'supabase_storage_admin';" 2>/dev/null)" ||
    fail prepare storage_admin_role_membership_check_failed
  [ "$membership_state" = "0" ] || fail prepare storage_admin_role_membership_unsafe
}

assert_payload() {
  [ -d "$PAYLOAD_DIRECTORY" ] && [ ! -L "$PAYLOAD_DIRECTORY" ] || fail payload unsafe_directory
  [ -f "$DUMP_PATH" ] && [ ! -L "$DUMP_PATH" ] || fail payload missing_dump
  [ -f "$MARKER_PATH" ] && [ ! -L "$MARKER_PATH" ] || fail payload missing_marker
  [ -f "$EXPECTATIONS_PATH" ] && [ ! -L "$EXPECTATIONS_PATH" ] || fail payload missing_expectations

  if ! RESTORE_DRILL_RUN_ID="$RESTORE_DRILL_RUN_ID" RESTORE_DRILL_MARKER_PATH="$MARKER_PATH" \
    RESTORE_DRILL_DUMP_PATH="$DUMP_PATH" node --input-type=module >/dev/null 2>&1 <<'NODE'
import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream, lstatSync, readFileSync } from "node:fs";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const marker = JSON.parse(readFileSync(process.env.RESTORE_DRILL_MARKER_PATH, "utf8"));
const expectedKeys = ["archive_key_hash", "dump_file", "dump_sha256", "profile", "run_id"];
if (
  Object.keys(marker).sort().join(",") !== expectedKeys.join(",") ||
  marker.run_id !== process.env.RESTORE_DRILL_RUN_ID ||
  marker.profile !== "scratch_full_v1" ||
  marker.dump_file !== "database.dump" ||
  !/^[a-f0-9]{64}$/.test(marker.archive_key_hash) ||
  !/^[a-f0-9]{64}$/.test(marker.dump_sha256) ||
  !lstatSync(process.env.RESTORE_DRILL_DUMP_PATH).isFile()
) process.exit(1);

const hash = createHash("sha256");
await pipeline(
  createReadStream(process.env.RESTORE_DRILL_DUMP_PATH),
  new Writable({
    write(chunk, _encoding, callback) {
      hash.update(chunk);
      callback();
    },
  }),
);
const actual = hash.digest("hex");
if (!timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(marker.dump_sha256, "hex"))) process.exit(1);
NODE
  then
    fail payload invalid_marker
  fi
}

read_expectations() {
  local values
  values="$(RESTORE_DRILL_EXPECTATIONS_PATH="$EXPECTATIONS_PATH" node --input-type=module 2>/dev/null <<'NODE'
import { lstatSync, readFileSync } from "node:fs";

const expectations = JSON.parse(readFileSync(process.env.RESTORE_DRILL_EXPECTATIONS_PATH, "utf8"));
const tables = ["draw_results", "draw_result_tiers", "profiles", "draw_games", "notifications", "user_draw_journal"];
if (
  !lstatSync(process.env.RESTORE_DRILL_EXPECTATIONS_PATH).isFile() ||
  !expectations || typeof expectations !== "object" || Array.isArray(expectations) ||
  Object.keys(expectations).sort().join(",") !== "migration_history,record_counts" ||
  !expectations.record_counts || typeof expectations.record_counts !== "object" || Array.isArray(expectations.record_counts) ||
  Object.keys(expectations.record_counts).length !== tables.length || Object.keys(expectations.record_counts).some((key) => !tables.includes(key)) ||
  tables.some((table) => !Number.isSafeInteger(expectations.record_counts[table]) || expectations.record_counts[table] < 0) ||
  !expectations.migration_history || typeof expectations.migration_history !== "object" || Array.isArray(expectations.migration_history) ||
  Object.keys(expectations.migration_history).sort().join(",") !== "count,latest_version,versions_sha256" ||
  !Number.isSafeInteger(expectations.migration_history.count) || expectations.migration_history.count < 0 ||
  typeof expectations.migration_history.latest_version !== "string" || !/^[A-Za-z0-9._-]+$/.test(expectations.migration_history.latest_version) ||
  typeof expectations.migration_history.versions_sha256 !== "string" || !/^[a-f0-9]{64}$/.test(expectations.migration_history.versions_sha256)
) process.exit(1);
process.stdout.write([
  expectations.migration_history.count,
  expectations.migration_history.latest_version,
  expectations.migration_history.versions_sha256,
  ...tables.map((table) => expectations.record_counts[table]),
].join("\n"));
NODE
)" || fail verify invalid_expectations
  mapfile -t EXPECTATION_VALUES <<< "$values"
  [ "${#EXPECTATION_VALUES[@]}" -eq 9 ] || fail verify invalid_expectations
}

is_allowlisted_missing_role_kind() {
  case "$1" in
    anon|authenticated|authenticator|dashboard_user|pgbouncer|postgres|service_role|supabase_admin|supabase_auth_admin|supabase_functions_admin|supabase_read_only_user|supabase_realtime_admin|supabase_replication_admin|supabase_storage_admin|pgsodium_keyholder|pgsodium_keyiduser|pgsodium_keymaker) return 0 ;;
    *) return 1 ;;
  esac
}

missing_role_kind_sha256() {
  printf '%s' "$1" | node --input-type=module -e 'import { createHash } from "node:crypto"; let value = ""; for await (const chunk of process.stdin) value += chunk; process.stdout.write(createHash("sha256").update(value, "utf8").digest("hex"));'
}

is_safe_missing_role_metadata() {
  local error_class="$1" kind="$2" sha256="$3"
  if [ "$error_class" != missing_role ]; then
    [ "$kind" = unknown ] && [ "$sha256" = unknown ]
  elif [ "$kind" = unknown ]; then
    [ "$sha256" = unknown ] || [[ "$sha256" =~ ^[a-f0-9]{64}$ ]]
  elif is_allowlisted_missing_role_kind "$kind"; then
    [ "$sha256" = "$(missing_role_kind_sha256 "$kind")" ]
  else
    return 1
  fi
}

is_allowlisted_missing_object_kind() {
  case "$1" in
    schema|relation|function|extension|type|database|publication|language|sequence|constraint) return 0 ;;
    *) return 1 ;;
  esac
}

is_safe_missing_object_metadata() {
  local error_class="$1" kind="$2" sha256="$3"
  if [ "$error_class" != missing_object ]; then
    [ "$kind" = unknown ] && [ "$sha256" = unknown ]
  elif [ "$kind" = unknown ]; then
    [ "$sha256" = unknown ]
  elif is_allowlisted_missing_object_kind "$kind"; then
    [[ "$sha256" =~ ^[a-f0-9]{64}$ ]]
  else
    return 1
  fi
}

is_safe_pg_restore_diagnostic() {
  local error_class missing_role_kind missing_role_sha256 missing_object_kind missing_object_sha256
  [[ "$1" =~ ^sqlstate=([0-9A-Z]{5}|unknown)\ toc_id=([0-9]+|unknown)\ toc_kind=(EXTENSION|SCHEMA|TABLE|TABLE_DATA|FUNCTION|ACL|DEFAULT_ACL|TRIGGER|CONSTRAINT|UNKNOWN)\ error_class=(ownership|permission|dependency|missing_role|duplicate|missing_object|unsupported|connection|invalid_dump|unknown)\ missing_role_kind=([a-z_]+)\ missing_role_sha256=([a-f0-9]{64}|unknown)\ missing_object_kind=(schema|relation|function|extension|type|database|publication|language|sequence|constraint|unknown)\ missing_object_sha256=([a-f0-9]{64}|unknown)$ ]] || return 1
  error_class="${BASH_REMATCH[4]}"
  missing_role_kind="${BASH_REMATCH[5]}"
  missing_role_sha256="${BASH_REMATCH[6]}"
  missing_object_kind="${BASH_REMATCH[7]}"
  missing_object_sha256="${BASH_REMATCH[8]}"
  is_safe_missing_role_metadata "$error_class" "$missing_role_kind" "$missing_role_sha256" || return 1
  is_safe_missing_object_metadata "$error_class" "$missing_object_kind" "$missing_object_sha256"
}

is_fixed_verify_internal_detail() {
  case "$1" in
    verify_internal_undefined_function|verify_internal_undefined_table|verify_internal_undefined_column|verify_internal_datatype|verify_internal_constraint|verify_internal_permission|verify_internal_syntax|verify_internal_plpgsql|verify_internal_unknown) return 0 ;;
    *) return 1 ;;
  esac
}

is_allowlisted_critical_policy_id() {
  case "$1" in
    user_roles_read|permissions_read|permissions_manage|role_permissions_read|role_permissions_manage|app_settings_read|app_settings_manage|auth_providers_read|auth_providers_manage|smtp_settings_read|smtp_settings_manage|webhooks_read|webhooks_manage|setting_history_read|audit_logs_admin_read|audit_logs_owner_read|profiles_read|profiles_update|profiles_insert|notifications_read|notifications_update|notifications_insert|user_draw_journal_manage) return 0 ;;
    *) return 1 ;;
  esac
}

is_allowlisted_critical_policy_table() {
  case "$1" in
    user_roles|permissions|role_permissions|app_settings|auth_providers|smtp_settings|webhooks|setting_history|audit_logs|profiles|notifications|user_draw_journal|unknown) return 0 ;;
    *) return 1 ;;
  esac
}

is_allowlisted_critical_policy_contract_kind() {
  case "$1" in
    extra|missing|attribute) return 0 ;;
    *) return 1 ;;
  esac
}

is_safe_verify_detail() {
  local detail="$1" policy_id="${2:-}" policy_table="${3:-}" policy_kind="${4:-}"
  [ "$detail" = unknown ] && [ -z "$policy_id" ] && [ -z "$policy_table" ] && [ -z "$policy_kind" ] && return 0
  is_fixed_verify_internal_detail "$detail" && [ -z "$policy_id" ] && [ -z "$policy_table" ] && [ -z "$policy_kind" ] && return 0
  if [ "$detail" = restore_drill_critical_policy_predicate_mismatch ]; then
    is_allowlisted_critical_policy_id "$policy_id" && [ -z "$policy_table" ] && [ -z "$policy_kind" ] || return 1
  elif [ "$detail" = restore_drill_critical_policy_contract_mismatch ]; then
    [ -z "$policy_id" ] && is_allowlisted_critical_policy_table "$policy_table" && is_allowlisted_critical_policy_contract_kind "$policy_kind" || return 1
  elif [ -n "$policy_id" ] || [ -n "$policy_table" ] || [ -n "$policy_kind" ]; then
    return 1
  fi
  [[ "$detail" =~ ^restore_drill_[a-z0-9_]{1,96}$ ]] || return 1
  validate_trusted_sql_file "$VERIFIER_PATH" && validate_trusted_sql_file "$TECHNICAL_ACL_VERIFY_PATH" || return 1
  if [ "$detail" = restore_drill_critical_policy_predicate_mismatch ]; then
    grep -Fq -- "RAISE EXCEPTION '$detail policy_id=%'" "$VERIFIER_PATH"
  elif [ "$detail" = restore_drill_critical_policy_contract_mismatch ]; then
    grep -Fq -- "RAISE EXCEPTION '$detail table=% kind=" "$VERIFIER_PATH"
  else
    grep -Fq -- "RAISE EXCEPTION '$detail'" "$VERIFIER_PATH" ||
      grep -Fq -- "RAISE EXCEPTION '$detail'" "$TECHNICAL_ACL_VERIFY_PATH"
  fi
}

is_safe_verify_line() {
  [ "$1" = unknown ] && return 0
  [[ "$1" =~ ^[1-9][0-9]*$ ]] && [ "$1" -le 100000 ]
}

parse_verify_diagnostic() {
  local detail policy_id policy_table policy_kind line
  [[ "$1" =~ ^detail=([a-z0-9_]+)(\ policy_id=([a-z0-9_]+))?(\ table=([a-z_]+)\ kind=([a-z_]+))?\ line=(unknown|[1-9][0-9]*)$ ]] || return 1
  detail="${BASH_REMATCH[1]}"
  policy_id="${BASH_REMATCH[3]:-}"
  policy_table="${BASH_REMATCH[5]:-}"
  policy_kind="${BASH_REMATCH[6]:-}"
  line="${BASH_REMATCH[7]}"
  is_safe_verify_detail "$detail" "$policy_id" "$policy_table" "$policy_kind" || return 1
  is_safe_verify_line "$line" || return 1
  VERIFY_DETAIL="$detail"
  VERIFY_POLICY_ID="$policy_id"
  VERIFY_POLICY_TABLE="$policy_table"
  VERIFY_POLICY_KIND="$policy_kind"
  VERIFY_LINE="$line"
}

is_safe_technical_acl_detail() {
  [ "$1" = unknown ] && return 0
  [[ "$1" =~ ^restore_drill_[a-z0-9_]{1,96}$ ]] || return 1
  validate_trusted_sql_file "$TECHNICAL_ACL_PATH" &&
    validate_trusted_sql_file "$TECHNICAL_ACL_VERIFY_PATH" || return 1
  grep -Fq -- "RAISE EXCEPTION '$1'" "$TECHNICAL_ACL_PATH" ||
    grep -Fq -- "RAISE EXCEPTION '$1'" "$TECHNICAL_ACL_VERIFY_PATH"
}

parse_technical_acl_diagnostic() {
  [[ "$1" =~ ^detail=(unknown|restore_drill_[a-z0-9_]{1,96})$ ]] || return 1
  is_safe_technical_acl_detail "${BASH_REMATCH[1]}"
}

cleanup_toc_files() {
  if [[ "$TOC_TEMP_DIR" =~ ^/tmp/restore-drill-toc\.[A-Za-z0-9]+$ ]] && [ -d "$TOC_TEMP_DIR" ] && [ ! -L "$TOC_TEMP_DIR" ] && [ "$(stat -c '%u' "$TOC_TEMP_DIR")" = "$(id -u)" ]; then
    rm -rf -- "$TOC_TEMP_DIR"
  fi
  TOC_TEMP_DIR=""
}

validate_private_toc_file() {
  local path="$1"
  [ -f "$path" ] && [ ! -L "$path" ] && [ "$(stat -c '%u' "$path")" = "$(id -u)" ] && [ "$(stat -c '%a' "$path")" = "600" ] && [ "$(stat -c '%s' "$path")" -le "$TOC_MAX_BYTES" ] || fail restore toc_filter_failed
}

validate_trusted_sql_file() {
  local path="$1" owner group mode size
  [ -f "$path" ] && [ ! -L "$path" ] || return 1
  owner="$(stat -c '%u' -- "$path" 2>/dev/null)" || return 1
  group="$(stat -c '%g' -- "$path" 2>/dev/null)" || return 1
  mode="$(stat -c '%a' -- "$path" 2>/dev/null)" || return 1
  size="$(stat -c '%s' -- "$path" 2>/dev/null)" || return 1
  [ "$owner" = "$TRUSTED_SQL_EXPECTED_OWNER_UID" ] && [ "$group" = "$TRUSTED_SQL_EXPECTED_OWNER_GID" ] &&
    [ "$mode" = "$TRUSTED_SQL_MODE" ] && [[ "$size" =~ ^[0-9]+$ ]] && [ "$size" -le "$TRUSTED_SQL_MAX_BYTES" ]
}

prepare_toc_lists() {
  [ -f "$TOC_FILTER_PATH" ] && [ ! -L "$TOC_FILTER_PATH" ] || fail restore toc_filter_failed
  TOC_TEMP_DIR="$(mktemp -d /tmp/restore-drill-toc.XXXXXXXX)" || fail restore toc_tmp_failed
  chmod 700 "$TOC_TEMP_DIR" || fail restore toc_tmp_failed
  [ "$(stat -c '%u' "$TOC_TEMP_DIR")" = "$(id -u)" ] && [ "$(stat -c '%a' "$TOC_TEMP_DIR")" = "700" ] || fail restore toc_tmp_failed
  TOC_LIST_PATH="$TOC_TEMP_DIR/toc.list"
  TOC_PRE_LIST_PATH="$TOC_TEMP_DIR/pre.list"
  TOC_ACL_LIST_PATH="$TOC_TEMP_DIR/acl.list"

  pg_restore --list "$DUMP_PATH" > "$TOC_LIST_PATH" 2>/dev/null || fail restore toc_list_failed
  chmod 600 "$TOC_LIST_PATH" || fail restore toc_filter_failed
  validate_private_toc_file "$TOC_LIST_PATH"
  node "$TOC_FILTER_PATH" technical-acl-contract "$TOC_LIST_PATH" >/dev/null 2>&1 ||
    fail restore technical_acl_contract_failed
  node "$TOC_FILTER_PATH" without-protected-acl "$TOC_LIST_PATH" "$TOC_PRE_LIST_PATH" >/dev/null 2>&1 || fail restore toc_filter_failed
  node "$TOC_FILTER_PATH" only-wrapper-acl "$TOC_LIST_PATH" "$TOC_ACL_LIST_PATH" >/dev/null 2>&1 || fail restore toc_filter_failed
  validate_private_toc_file "$TOC_PRE_LIST_PATH"
  validate_private_toc_file "$TOC_ACL_LIST_PATH"
}

restore_payload_phase() {
  local section="$1" use_list="$2" diagnostic restore_exit
  local -a restore_args=(--exit-on-error --no-owner --verbose)

  [ -z "$section" ] || restore_args+=(--section="$section")
  [ -z "$use_list" ] || restore_args+=(--use-list="$use_list")

  if diagnostic="$({ PGPASSWORD="$POSTGRES_PASSWORD" pg_restore \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_TARGET_DATABASE" \
    "${restore_args[@]}" \
    "$DUMP_PATH" >/dev/null; } 2>&1 | node "$PG_RESTORE_DIAGNOSTIC_PARSER")"; then
    return
  else
    restore_exit=$?
  fi

  [[ "$restore_exit" =~ ^[1-9][0-9]*$ ]] && [ "$restore_exit" -le 255 ] || restore_exit=1
  is_safe_pg_restore_diagnostic "$diagnostic" || diagnostic="sqlstate=unknown toc_id=unknown toc_kind=UNKNOWN error_class=unknown missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown"
  printf 'pg_restore_exit=%s %s\n' "$restore_exit" "$diagnostic"
  fail restore pg_restore_failed
}

bootstrap_pg_graphql_compatibility() {
  [ -f "$BOOTSTRAP_PATH" ] && [ ! -L "$BOOTSTRAP_PATH" ] || fail restore bootstrap_failed

  PGPASSWORD="$POSTGRES_PASSWORD" psql -X --no-psqlrc \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_TARGET_DATABASE" \
    -v ON_ERROR_STOP=1 \
    --file "$BOOTSTRAP_PATH" >/dev/null 2>&1 || fail restore bootstrap_failed
}

bootstrap_technical_acl() {
  local diagnostic
  validate_trusted_sql_file "$TECHNICAL_ACL_PATH" &&
    validate_trusted_sql_file "$TECHNICAL_ACL_VERIFY_PATH" || fail restore technical_acl_failed

  if diagnostic="$({ PGPASSWORD="$POSTGRES_PASSWORD" psql -X --no-psqlrc \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" \
    --dbname "$RESTORE_DRILL_TARGET_DATABASE" \
    -v ON_ERROR_STOP=1 \
    -v expected_run_id="$RESTORE_DRILL_RUN_ID" \
    --file "$TECHNICAL_ACL_PATH" >/dev/null; } 2>&1 | node "$TECHNICAL_ACL_DIAGNOSTIC_PARSER" "$TECHNICAL_ACL_PATH" "$TECHNICAL_ACL_VERIFY_PATH" 2>/dev/null)"; then
    return
  fi
  parse_technical_acl_diagnostic "$diagnostic" || diagnostic='detail=unknown'
  printf 'stage=restore phase=technical_acl result=failed code=technical_acl_failed %s\n' "$diagnostic"
  exit 1
}

restore_payload() {
  trap 'cleanup_toc_files' EXIT
  prepare_toc_lists
  restore_payload_phase pre-data "$TOC_PRE_LIST_PATH"
  bootstrap_pg_graphql_compatibility
  restore_payload_phase "" "$TOC_ACL_LIST_PATH"
  restore_payload_phase data ""
  restore_payload_phase post-data ""
  bootstrap_technical_acl
  cleanup_toc_files
  trap - EXIT
}

main() {
  local stage=preflight
  [ "$#" -eq 1 ] || fail preflight invalid_arguments
  case "$1" in
    --restore|--verify|--check-db|--prepare-db|--backup-id-hash) ;;
    *) fail preflight invalid_arguments ;;
  esac
  [[ "${RESTORE_DRILL_RUN_ID:-}" =~ ^[a-f0-9]{32}$ ]] || fail preflight invalid_run_id
  [ "$1" = "--prepare-db" ] && stage=prepare
  require_command node "$stage"
  require_command psql "$stage"

  if [ "${1:-}" = "--check-db" ]; then
    assert_control_connection preflight
    printf 'stage=preflight result=success\n'
    return
  fi

  if [ "${1:-}" = "--prepare-db" ]; then
    assert_control_connection prepare
    ensure_scratch_realtime_role
    neutralize_scratch_read_only_role
    normalize_scratch_storage_admin_role
    prepare_target_database
    assert_target_connection prepare
    printf 'stage=prepare result=success\n'
    return
  fi

  assert_target_connection preflight

  if [ "${1:-}" = "--backup-id-hash" ]; then
    assert_payload
    RESTORE_DRILL_MARKER_PATH="$MARKER_PATH" node --input-type=module <<'NODE'
import { readFileSync } from "node:fs";

const marker = JSON.parse(readFileSync(process.env.RESTORE_DRILL_MARKER_PATH, "utf8"));
if (!/^[a-f0-9]{64}$/.test(marker.archive_key_hash)) process.exit(1);
process.stdout.write(`${marker.archive_key_hash}\n`);
NODE
    return
  fi

  if [ "${1:-}" = "--verify" ]; then
    local verify_diagnostic
    read_expectations
    validate_trusted_sql_file "$VERIFIER_PATH" &&
      validate_trusted_sql_file "$TECHNICAL_ACL_VERIFY_PATH" || fail verify verifier_missing
    JWT_SHA256="$(PGPASSWORD="$POSTGRES_PASSWORD" psql --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" --dbname "$RESTORE_DRILL_TARGET_DATABASE" --tuples-only --no-align --command "SHOW predikta.restore_drill_jwt_sha256;" 2>/dev/null)"
    [[ "$JWT_SHA256" =~ ^[a-f0-9]{64}$ ]] || fail verify invalid_jwt_marker
    JWT_EXPIRY="$(PGPASSWORD="$POSTGRES_PASSWORD" psql --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" --dbname "$RESTORE_DRILL_TARGET_DATABASE" --tuples-only --no-align --command "SHOW predikta.restore_drill_jwt_exp;" 2>/dev/null)"
    [[ "$JWT_EXPIRY" =~ ^[1-9][0-9]*$ ]] || fail verify invalid_jwt_expiry_marker
    if verify_diagnostic="$({ PGPASSWORD="$POSTGRES_PASSWORD" psql -X --no-psqlrc \
      --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username "$RESTORE_DRILL_DB_USER" --dbname "$RESTORE_DRILL_TARGET_DATABASE" \
       -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -v expected_run_id="$RESTORE_DRILL_RUN_ID" -v expected_jwt_sha256="$JWT_SHA256" -v expected_jwt_expiry="$JWT_EXPIRY" \
      -v expected_migration_count="${EXPECTATION_VALUES[0]}" -v expected_migration_latest_version="${EXPECTATION_VALUES[1]}" -v expected_migration_versions_sha256="${EXPECTATION_VALUES[2]}" \
      -v expected_draw_results_count="${EXPECTATION_VALUES[3]}" -v expected_draw_result_tiers_count="${EXPECTATION_VALUES[4]}" -v expected_profiles_count="${EXPECTATION_VALUES[5]}" -v expected_draw_games_count="${EXPECTATION_VALUES[6]}" -v expected_notifications_count="${EXPECTATION_VALUES[7]}" -v expected_user_draw_journal_count="${EXPECTATION_VALUES[8]}" \
      --file "$VERIFIER_PATH" >/dev/null; } 2>&1 | node "$VERIFY_DIAGNOSTIC_PARSER" "$VERIFIER_PATH" 2>/dev/null)"; then
      printf 'stage=verify result=success\n'
      return
    fi
    parse_verify_diagnostic "$verify_diagnostic" || { VERIFY_DETAIL=unknown; VERIFY_POLICY_ID=""; VERIFY_POLICY_TABLE=""; VERIFY_POLICY_KIND=""; VERIFY_LINE=unknown; }
    if [ -n "${VERIFY_POLICY_ID:-}" ]; then
      printf 'stage=verify result=failed code=verification_failed detail=%s policy_id=%s line=%s\n' "$VERIFY_DETAIL" "$VERIFY_POLICY_ID" "$VERIFY_LINE"
    elif [ -n "${VERIFY_POLICY_TABLE:-}" ]; then
      printf 'stage=verify result=failed code=verification_failed detail=%s table=%s kind=%s line=%s\n' "$VERIFY_DETAIL" "$VERIFY_POLICY_TABLE" "$VERIFY_POLICY_KIND" "$VERIFY_LINE"
    else
      printf 'stage=verify result=failed code=verification_failed detail=%s line=%s\n' "$VERIFY_DETAIL" "$VERIFY_LINE"
    fi
    exit 1
  fi

  require_command pg_restore
  assert_payload
  restore_payload
  printf 'stage=restore result=success\n'
}

main "$@"
