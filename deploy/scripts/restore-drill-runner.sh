#!/usr/bin/env bash
# Restores only an authenticated custom dump into the isolated scratch cluster.
set -euo pipefail

readonly RESTORE_DRILL_HOST="restore-drill-db"
readonly RESTORE_DRILL_DATABASE="postgres"
readonly PAYLOAD_DIRECTORY=/payload
readonly DUMP_PATH=/payload/database.dump
readonly MARKER_PATH=/payload/integrity.json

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

  if ! RESTORE_DRILL_RUN_ID="$RESTORE_DRILL_RUN_ID" RESTORE_DRILL_MARKER_PATH="$MARKER_PATH" \
    RESTORE_DRILL_DUMP_PATH="$DUMP_PATH" node --input-type=module >/dev/null 2>&1 <<'NODE'
import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream, lstatSync, readFileSync } from "node:fs";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const marker = JSON.parse(readFileSync(process.env.RESTORE_DRILL_MARKER_PATH, "utf8"));
const expectedKeys = ["dump_file", "dump_sha256", "profile", "run_id"];
if (
  Object.keys(marker).sort().join(",") !== expectedKeys.join(",") ||
  marker.run_id !== process.env.RESTORE_DRILL_RUN_ID ||
  marker.profile !== "scratch_full_v1" ||
  marker.dump_file !== "database.dump" ||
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

main() {
  [[ "${RESTORE_DRILL_RUN_ID:-}" =~ ^[a-f0-9]{32}$ ]] || fail preflight invalid_run_id
  [ "$#" -le 1 ] || fail preflight invalid_arguments
  [ "${1:-}" = "" ] || [ "${1:-}" = "--check-db" ] || fail preflight invalid_arguments
  require_command node
  require_command psql
  assert_connection

  if [ "${1:-}" = "--check-db" ]; then
    printf 'stage=preflight result=success\n'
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
}

main "$@"
