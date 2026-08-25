#!/usr/bin/env bash
# Restores only an authenticated custom dump into the isolated scratch cluster.
set -euo pipefail

readonly RESTORE_DRILL_HOST="restore-drill-db"
readonly RESTORE_DRILL_DATABASE="postgres"
readonly PAYLOAD_DIRECTORY=/payload
readonly DUMP_PATH=/payload/database.dump
readonly MARKER_PATH=/payload/integrity.json
readonly EXPECTATIONS_PATH=/payload/verification-expectations.json
readonly VERIFIER_PATH=/app/deploy/scripts/lib/restore-drill-verify.sql
JWT_SHA256=""
JWT_EXPIRY=""

fail() {
  printf 'stage=%s result=failed code=%s\n' "$1" "$2"
  exit 1
}

require_command() {
  command -v "$1" >/dev/null 2>&1 || fail preflight command_missing
}

assert_connection() {
  [ "${POSTGRES_HOST:-}" = "$RESTORE_DRILL_HOST" ] || fail preflight wrong_host
  [[ "${POSTGRES_PORT:-}" =~ ^[1-9][0-9]*$ ]] || fail preflight wrong_port
  [ -n "${POSTGRES_PASSWORD:-}" ] || fail preflight missing_password

  PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username postgres \
    --dbname "$RESTORE_DRILL_DATABASE" \
    --tuples-only --no-align \
    --command "SELECT current_database();" 2>/dev/null | grep -Fxq "$RESTORE_DRILL_DATABASE" ||
    fail preflight wrong_database

  PGPASSWORD="$POSTGRES_PASSWORD" psql \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username postgres \
    --dbname "$RESTORE_DRILL_DATABASE" \
    --tuples-only --no-align \
    --command "SHOW predikta.restore_drill_run_id;" 2>/dev/null | grep -Fxq "$RESTORE_DRILL_RUN_ID" ||
    fail preflight wrong_run_marker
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
)" || fail payload invalid_expectations
  mapfile -t EXPECTATION_VALUES <<< "$values"
  [ "${#EXPECTATION_VALUES[@]}" -eq 9 ] || fail payload invalid_expectations
}

main() {
  [[ "${RESTORE_DRILL_RUN_ID:-}" =~ ^[a-f0-9]{32}$ ]] || fail preflight invalid_run_id
  [ "$#" -le 1 ] || fail preflight invalid_arguments
  [ "${1:-}" = "" ] || [ "${1:-}" = "--check-db" ] || [ "${1:-}" = "--backup-id-hash" ] || fail preflight invalid_arguments
  require_command node
  require_command psql
  assert_connection

  if [ "${1:-}" = "--check-db" ]; then
    printf 'stage=preflight result=success\n'
    return
  fi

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

  require_command pg_restore
  assert_payload
  PGPASSWORD="$POSTGRES_PASSWORD" pg_restore \
    --host "$RESTORE_DRILL_HOST" \
    --port "$POSTGRES_PORT" \
    --username postgres \
    --dbname "$RESTORE_DRILL_DATABASE" \
    --clean \
    --if-exists \
    --exit-on-error \
    --no-owner \
    "$DUMP_PATH" >/dev/null 2>&1 || fail restore pg_restore_failed
  printf 'stage=restore result=success\n'
  read_expectations
  [ -f "$VERIFIER_PATH" ] && [ ! -L "$VERIFIER_PATH" ] || fail verify verifier_missing
  JWT_SHA256="$(PGPASSWORD="$POSTGRES_PASSWORD" psql --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username postgres --dbname "$RESTORE_DRILL_DATABASE" --tuples-only --no-align --command "SHOW predikta.restore_drill_jwt_sha256;" 2>/dev/null)"
  [[ "$JWT_SHA256" =~ ^[a-f0-9]{64}$ ]] || fail verify invalid_jwt_marker
  JWT_EXPIRY="$(PGPASSWORD="$POSTGRES_PASSWORD" psql --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username postgres --dbname "$RESTORE_DRILL_DATABASE" --tuples-only --no-align --command "SHOW predikta.restore_drill_jwt_exp;" 2>/dev/null)"
  [[ "$JWT_EXPIRY" =~ ^[1-9][0-9]*$ ]] || fail verify invalid_jwt_expiry_marker
  PGPASSWORD="$POSTGRES_PASSWORD" psql -X --no-psqlrc \
    --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" --username postgres --dbname "$RESTORE_DRILL_DATABASE" \
    -v ON_ERROR_STOP=1 -v expected_run_id="$RESTORE_DRILL_RUN_ID" -v expected_jwt_sha256="$JWT_SHA256" -v expected_jwt_expiry="$JWT_EXPIRY" \
    -v expected_migration_count="${EXPECTATION_VALUES[0]}" -v expected_migration_latest_version="${EXPECTATION_VALUES[1]}" -v expected_migration_versions_sha256="${EXPECTATION_VALUES[2]}" \
    -v expected_draw_results_count="${EXPECTATION_VALUES[3]}" -v expected_draw_result_tiers_count="${EXPECTATION_VALUES[4]}" -v expected_profiles_count="${EXPECTATION_VALUES[5]}" -v expected_draw_games_count="${EXPECTATION_VALUES[6]}" -v expected_notifications_count="${EXPECTATION_VALUES[7]}" -v expected_user_draw_journal_count="${EXPECTATION_VALUES[8]}" \
    --file "$VERIFIER_PATH" >/dev/null 2>&1 || fail verify verification_failed
  printf 'stage=verify result=success\n'
}

main "$@"
