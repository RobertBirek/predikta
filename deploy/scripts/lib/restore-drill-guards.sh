#!/usr/bin/env bash

# This must remain a literal, never a configurable connection target.
RESTORE_DRILL_DATABASE="predikta_restore_drill"
readonly RESTORE_DRILL_DATABASE

restore_drill_assert_database() {
  if [ "${1:-}" != "predikta_restore_drill" ]; then
    printf '%s\n' 'restore drill requires the literal scratch database' >&2
    return 1
  fi
}

restore_drill_stage() {
  case "${1:-}" in
    preflight|download|decrypt|signature|checksums|schema|data|verify|cleanup)
      printf '%s\n' "$1"
      ;;
    *)
      printf '%s\n' unknown
      ;;
  esac
}

restore_drill_require_backup_files() {
  local directory="$1"
  RESTORE_DRILL_DIRECTORY="$directory" node --input-type=module - <<'NODE'
import { lstatSync } from "node:fs";
import { relative, resolve } from "node:path";

const directory = resolve(process.env.RESTORE_DRILL_DIRECTORY);
for (const required of ["manifest.json", "signature.json", "checksums.json", "roles.sql", "schema.sql", "data.sql"]) {
  const path = resolve(directory, required);
  const fromDirectory = relative(directory, path);
  if (!fromDirectory || fromDirectory.startsWith("..") || !lstatSync(path).isFile()) process.exit(1);
}
NODE
}

restore_drill_validate_archive() {
  local archive="$1" max_decompressed_bytes="$2" max_files="$3" names_file verbose_file
  [[ "$max_decompressed_bytes" =~ ^[1-9][0-9]*$ ]] || return 1
  [[ "$max_files" =~ ^[1-9][0-9]*$ ]] || return 1
  names_file="$(mktemp)" || return 1
  verbose_file="$(mktemp)" || { rm -f "$names_file"; return 1; }
  trap 'rm -f "$names_file" "$verbose_file"' RETURN
  tar --list --gzip --file "$archive" > "$names_file" || return 1
  tar --list --verbose --gzip --numeric-owner --full-time --file "$archive" > "$verbose_file" || return 1
  RESTORE_DRILL_ARCHIVE_NAMES="$names_file" RESTORE_DRILL_ARCHIVE_VERBOSE="$verbose_file" \
    RESTORE_DRILL_MAX_DECOMPRESSED_BYTES="$max_decompressed_bytes" RESTORE_DRILL_MAX_ARCHIVE_FILES="$max_files" \
    node --input-type=module - <<'NODE'
import { readFileSync } from "node:fs";

const names = readFileSync(process.env.RESTORE_DRILL_ARCHIVE_NAMES, "utf8").split("\n").filter(Boolean);
const verbose = readFileSync(process.env.RESTORE_DRILL_ARCHIVE_VERBOSE, "utf8").split("\n").filter(Boolean);
const maxBytes = Number(process.env.RESTORE_DRILL_MAX_DECOMPRESSED_BYTES);
const maxFiles = Number(process.env.RESTORE_DRILL_MAX_ARCHIVE_FILES);
const expectedFiles = new Set([
  "manifest.json", "signature.json", "checksums.json", "roles.sql", "schema.sql", "data.sql",
  "storage.tar.gz", "storage-manifest.json", "migration-history/index.json",
]);
const expectedDirectories = new Set(["", "migration-history"]);

if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || !Number.isSafeInteger(maxFiles) || maxFiles < 1) process.exit(1);
if (names.length === 0 || names.length > maxFiles || names.length !== verbose.length) process.exit(1);
const normalizedNames = names.map((rawName) => {
  const isRootEntry = rawName === "." || rawName === "./";
  const name = isRootEntry ? "" : rawName.replace(/^(?:\.\/)+/, "").replace(/\/$/, "");
  if (
    rawName.startsWith("/") ||
    rawName.includes("\0") ||
    name.split("/").includes("..") ||
    (name === "" && !isRootEntry)
  ) process.exit(1);
  return name;
});
if (new Set(normalizedNames).size !== normalizedNames.length) process.exit(1);

let totalBytes = 0;
for (let index = 0; index < names.length; index += 1) {
  const name = normalizedNames[index];
  const isMigrationSql = /^migration-history\/[^/]+\.sql$/.test(name);
  if (!expectedFiles.has(name) && !expectedDirectories.has(name) && !isMigrationSql) process.exit(1);

  const fields = verbose[index].trim().split(/\s+/);
  if (!/^[\-d]/.test(verbose[index]) || fields.length < 4 || !/^\d+\/\d+$/.test(fields[1])) process.exit(1);
  const size = Number(fields[2]);
  if (!Number.isSafeInteger(size) || size < 0) process.exit(1);
  totalBytes += size;
  if (!Number.isSafeInteger(totalBytes) || totalBytes > maxBytes) process.exit(1);
}

for (const file of expectedFiles) {
  if (!normalizedNames.includes(file)) process.exit(1);
}
NODE
}

restore_drill_validate_scratch_full_archive() {
  local archive="$1" max_decompressed_bytes="$2" max_files="$3" names_file verbose_file
  [[ "$max_decompressed_bytes" =~ ^[1-9][0-9]*$ ]] || return 1
  [[ "$max_files" =~ ^[1-9][0-9]*$ ]] || return 1
  names_file="$(mktemp)" || return 1
  verbose_file="$(mktemp)" || { rm -f "$names_file"; return 1; }
  trap 'rm -f "$names_file" "$verbose_file"' RETURN
  tar --list --gzip --file "$archive" > "$names_file" || return 1
  tar --list --verbose --gzip --numeric-owner --full-time --file "$archive" > "$verbose_file" || return 1
  RESTORE_DRILL_ARCHIVE_NAMES="$names_file" RESTORE_DRILL_ARCHIVE_VERBOSE="$verbose_file" \
    RESTORE_DRILL_MAX_DECOMPRESSED_BYTES="$max_decompressed_bytes" RESTORE_DRILL_MAX_ARCHIVE_FILES="$max_files" \
    node --input-type=module - <<'NODE'
import { readFileSync } from "node:fs";

const names = readFileSync(process.env.RESTORE_DRILL_ARCHIVE_NAMES, "utf8").split("\n").filter(Boolean);
const verbose = readFileSync(process.env.RESTORE_DRILL_ARCHIVE_VERBOSE, "utf8").split("\n").filter(Boolean);
const maxBytes = Number(process.env.RESTORE_DRILL_MAX_DECOMPRESSED_BYTES);
const maxFiles = Number(process.env.RESTORE_DRILL_MAX_ARCHIVE_FILES);
const expectedFiles = new Set([
  "manifest.json", "signature.json", "checksums.json", "roles.sql", "database.dump",
  "storage.tar.gz", "storage-manifest.json", "migration-history/index.json",
]);
const expectedDirectories = new Set(["", "migration-history"]);

if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || !Number.isSafeInteger(maxFiles) || maxFiles < 1) process.exit(1);
if (names.length === 0 || names.length > maxFiles || names.length !== verbose.length) process.exit(1);
const normalizedNames = names.map((rawName) => {
  const isRootEntry = rawName === "." || rawName === "./";
  const name = isRootEntry ? "" : rawName.replace(/^(?:\.\/)+/, "").replace(/\/$/, "");
  if (rawName.startsWith("/") || rawName.includes("\0") || name.split("/").includes("..") || (name === "" && !isRootEntry)) process.exit(1);
  return name;
});
if (new Set(normalizedNames).size !== normalizedNames.length) process.exit(1);

let totalBytes = 0;
for (let index = 0; index < names.length; index += 1) {
  const name = normalizedNames[index];
  const isMigrationSql = /^migration-history\/[^/]+\.sql$/.test(name);
  if (!expectedFiles.has(name) && !expectedDirectories.has(name) && !isMigrationSql) process.exit(1);
  const fields = verbose[index].trim().split(/\s+/);
  if (!/^[\-d]/.test(verbose[index]) || fields.length < 4 || !/^\d+\/\d+$/.test(fields[1])) process.exit(1);
  const size = Number(fields[2]);
  if (!Number.isSafeInteger(size) || size < 0) process.exit(1);
  totalBytes += size;
  if (!Number.isSafeInteger(totalBytes) || totalBytes > maxBytes) process.exit(1);
}

for (const file of expectedFiles) {
  if (!normalizedNames.includes(file)) process.exit(1);
}
NODE
}

restore_drill_validate_signature() {
  local directory="$1" verification_key="$2"
  RESTORE_DRILL_DIRECTORY="$directory" RESTORE_DRILL_VERIFICATION_KEY="$verification_key" node --input-type=module - <<'NODE'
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
}

restore_drill_validate_checksums() {
  local directory="$1"
  RESTORE_DRILL_DIRECTORY="$directory" node --input-type=module - <<'NODE'
import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream, lstatSync, readFileSync } from "node:fs";
import { posix, relative, resolve } from "node:path";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const directory = resolve(process.env.RESTORE_DRILL_DIRECTORY);
const checksums = JSON.parse(readFileSync(resolve(directory, "checksums.json"), "utf8"));
const hashFile = async (path) => {
  const hash = createHash("sha256");
  await pipeline(
    createReadStream(path),
    new Writable({
      write(chunk, _encoding, callback) {
        hash.update(chunk);
        callback();
      },
    }),
  );
  return hash.digest("hex");
};
if (!Array.isArray(checksums.files) || checksums.files.length === 0) process.exit(1);
for (const entry of checksums.files) {
  if (!entry || typeof entry.path !== "string" || typeof entry.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(entry.sha256)) {
    process.exit(1);
  }
  if (posix.normalize(entry.path) !== entry.path) process.exit(1);
  const path = resolve(directory, entry.path);
  const pathFromDirectory = relative(directory, path);
  if (!pathFromDirectory || pathFromDirectory.startsWith("..") || pathFromDirectory.includes("/../")) process.exit(1);
  if (!lstatSync(path).isFile()) process.exit(1);
  const actual = await hashFile(path);
  if (!timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(entry.sha256, "hex"))) process.exit(1);
}
NODE
}

restore_drill_validate_restore_payload() {
  local directory="$1"
  RESTORE_DRILL_DIRECTORY="$directory" node --input-type=module - <<'NODE'
import { lstatSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";

const directory = resolve(process.env.RESTORE_DRILL_DIRECTORY);
const checksums = JSON.parse(readFileSync(resolve(directory, "checksums.json"), "utf8"));
for (const required of ["manifest.json", "signature.json", "checksums.json", "roles.sql", "schema.sql", "data.sql"]) {
  const path = resolve(directory, required);
  const fromDirectory = relative(directory, path);
  if (!fromDirectory || fromDirectory.startsWith("..") || !lstatSync(path).isFile()) process.exit(1);
  if (["manifest.json", "roles.sql", "schema.sql", "data.sql"].includes(required) && (checksums.files ?? []).filter((entry) => entry?.path === required).length !== 1) process.exit(1);
}
NODE
  restore_drill_validate_checksums "$directory"
}

restore_drill_validate_scratch_full_payload() {
  local directory="$1"
  RESTORE_DRILL_DIRECTORY="$directory" node --input-type=module - <<'NODE'
import { lstatSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";

const directory = resolve(process.env.RESTORE_DRILL_DIRECTORY);
const checksums = JSON.parse(readFileSync(resolve(directory, "checksums.json"), "utf8"));
const requiredFiles = [
  "manifest.json", "signature.json", "checksums.json", "roles.sql", "database.dump",
  "storage.tar.gz", "storage-manifest.json", "migration-history/index.json",
];
const checksummedFiles = [
  "manifest.json", "roles.sql", "database.dump", "storage.tar.gz", "storage-manifest.json",
  "migration-history/index.json",
];
for (const required of requiredFiles) {
  const path = resolve(directory, required);
  const fromDirectory = relative(directory, path);
  if (!fromDirectory || fromDirectory.startsWith("..") || !lstatSync(path).isFile()) process.exit(1);
}
if (!Array.isArray(checksums.files)) process.exit(1);
for (const required of checksummedFiles) {
  if (checksums.files.filter((entry) => entry?.path === required).length !== 1) process.exit(1);
}
NODE
  restore_drill_validate_checksums "$directory"
}

restore_drill_validate_scratch_full_manifest() {
  local directory="$1" max_age_seconds="$2"
  RESTORE_DRILL_DIRECTORY="$directory" RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS="$max_age_seconds" node --input-type=module - <<'NODE'
import { readFileSync } from "node:fs";
import { join } from "node:path";

const manifest = JSON.parse(readFileSync(join(process.env.RESTORE_DRILL_DIRECTORY, "manifest.json"), "utf8"));
const maxAgeSeconds = Number(process.env.RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS);
const requiredFiles = [
  "manifest.json", "roles.sql", "database.dump", "checksums.json",
  "storage.tar.gz", "storage-manifest.json", "migration-history/index.json",
];
const excludedTableData = [
  "public.app_releases", "public.audit_logs", "public.backup_catalog", "public.connection_profiles_meta",
  "public.migration_jobs", "public.restore_jobs",
];
const countedTables = ["draw_results", "draw_result_tiers", "profiles", "draw_games", "notifications", "user_draw_journal"];
const hasExactMembers = (actual, expected) =>
  Array.isArray(actual) && actual.length === expected.length && new Set(actual).size === actual.length && expected.every((value) => actual.includes(value));

if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1) process.exit(1);
if (
  !manifest ||
  manifest.backup_format_version !== "1.0.0" ||
  manifest.live_restore_safe !== false ||
  manifest.restore_profile !== "scratch_full_v1" ||
  manifest.includes_roles !== false ||
  manifest.includes_schema !== false ||
  manifest.includes_data !== false ||
  manifest.includes_storage !== true ||
  manifest.database_dump?.file !== "database.dump" ||
  manifest.database_dump?.format !== "custom" ||
  manifest.database_dump?.preserves_acl !== true ||
  manifest.database_dump?.restores_owner !== false ||
  manifest.checksums?.file !== "checksums.json" ||
  manifest.checksums?.algorithm !== "sha256" ||
  manifest.storage?.archive_file !== "storage.tar.gz" ||
  manifest.storage?.manifest_file !== "storage-manifest.json" ||
  manifest.migration_history?.index_file !== "migration-history/index.json" ||
  !Number.isSafeInteger(manifest.migration_history?.count) ||
  manifest.migration_history.count < 0 ||
  typeof manifest.migration_history?.latest_version !== "string" ||
  !/^[A-Za-z0-9._-]+$/.test(manifest.migration_history.latest_version) ||
  !hasExactMembers(manifest.required_files, requiredFiles) ||
  !hasExactMembers(manifest.excluded_table_data, excludedTableData)
) process.exit(1);
if (typeof manifest.created_at !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(manifest.created_at)) process.exit(1);
const createdAt = Date.parse(manifest.created_at);
const age = Date.now() - createdAt;
if (!Number.isFinite(createdAt) || age < 0 || age > maxAgeSeconds * 1000) process.exit(1);
if (!manifest.record_counts || typeof manifest.record_counts !== "object" || Array.isArray(manifest.record_counts) || Object.keys(manifest.record_counts).length !== countedTables.length || Object.keys(manifest.record_counts).some((key) => !countedTables.includes(key))) process.exit(1);
for (const table of countedTables) {
  if (!Number.isSafeInteger(manifest.record_counts[table]) || manifest.record_counts[table] < 0) process.exit(1);
}
NODE
}

restore_drill_assert_run_id() {
  [[ "${1:-}" =~ ^[a-f0-9]{32}$ ]]
}

restore_drill_write_payload_marker() {
  local payload_directory="$1" run_id="$2" dump_path="$3" archive_key="$4"
  RESTORE_DRILL_PAYLOAD_DIRECTORY="$payload_directory" RESTORE_DRILL_RUN_ID="$run_id" \
    RESTORE_DRILL_DUMP_PATH="$dump_path" RESTORE_DRILL_ARCHIVE_KEY="$archive_key" node --input-type=module - <<'NODE'
import { createHash } from "node:crypto";
import { chmodSync, createReadStream, existsSync, lstatSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const payloadDirectory = resolve(process.env.RESTORE_DRILL_PAYLOAD_DIRECTORY);
const dumpPath = resolve(process.env.RESTORE_DRILL_DUMP_PATH);
const runId = process.env.RESTORE_DRILL_RUN_ID ?? "";
const archiveKey = process.env.RESTORE_DRILL_ARCHIVE_KEY ?? "";
const markerPath = resolve(payloadDirectory, "integrity.json");
const expectationsPath = resolve(payloadDirectory, "verification-expectations.json");
if (
  !/^[a-f0-9]{32}$/.test(runId) ||
  !/^scratch-full_[A-Za-z0-9._-]*\.tar\.gz$/.test(archiveKey) ||
  relative(payloadDirectory, dumpPath) !== "database.dump" ||
  relative(payloadDirectory, markerPath) !== "integrity.json" ||
  !lstatSync(dumpPath).isFile() ||
  relative(payloadDirectory, expectationsPath) !== "verification-expectations.json" ||
  !lstatSync(expectationsPath).isFile() ||
  existsSync(markerPath)
) process.exit(1);

const hash = createHash("sha256");
await pipeline(
  createReadStream(dumpPath),
  new Writable({
    write(chunk, _encoding, callback) {
      hash.update(chunk);
      callback();
    },
  }),
);

const marker = {
  run_id: runId,
  profile: "scratch_full_v1",
  dump_file: "database.dump",
  dump_sha256: hash.digest("hex"),
  archive_key_hash: createHash("sha256").update(archiveKey, "utf8").digest("hex"),
};
writeFileSync(markerPath, JSON.stringify(marker), { encoding: "utf8", flag: "wx", mode: 0o400 });
chmodSync(markerPath, 0o400);
NODE
}

restore_drill_write_verification_expectations() {
  local directory="$1" payload_directory="$2"
  RESTORE_DRILL_DIRECTORY="$directory" RESTORE_DRILL_PAYLOAD_DIRECTORY="$payload_directory" node --input-type=module - <<'NODE'
import { createHash } from "node:crypto";
import { chmodSync, existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";

const directory = resolve(process.env.RESTORE_DRILL_DIRECTORY);
const payloadDirectory = resolve(process.env.RESTORE_DRILL_PAYLOAD_DIRECTORY);
const output = resolve(payloadDirectory, "verification-expectations.json");
const countTables = ["draw_results", "draw_result_tiers", "profiles", "draw_games", "notifications", "user_draw_journal"];
const manifest = JSON.parse(readFileSync(resolve(directory, "manifest.json"), "utf8"));
const counts = manifest?.record_counts;
const migration = manifest?.migration_history;
const migrationIndex = JSON.parse(readFileSync(resolve(directory, "migration-history/index.json"), "utf8"));
const versions = Array.isArray(migrationIndex?.migrations)
  ? migrationIndex.migrations.map((entry) => entry?.file?.replace(/\.sql$/, "")).sort()
  : [];
if (
  relative(payloadDirectory, output) !== "verification-expectations.json" ||
  existsSync(output) ||
  !lstatSync(payloadDirectory).isDirectory() ||
  !counts || typeof counts !== "object" || Array.isArray(counts) ||
  Object.keys(counts).length !== countTables.length || Object.keys(counts).some((key) => !countTables.includes(key)) ||
  countTables.some((table) => !Number.isSafeInteger(counts[table]) || counts[table] < 0) ||
  !migration || !Number.isSafeInteger(migration.count) || migration.count < 0 ||
  typeof migration.latest_version !== "string" || !/^[A-Za-z0-9._-]+$/.test(migration.latest_version) ||
  versions.length !== migration.count || versions.some((version) => typeof version !== "string" || !/^[A-Za-z0-9._-]+$/.test(version)) ||
  new Set(versions).size !== versions.length || migration.latest_version !== versions.at(-1)
) process.exit(1);
writeFileSync(output, JSON.stringify({
  record_counts: Object.fromEntries(countTables.map((table) => [table, counts[table]])),
  migration_history: {
    count: migration.count,
    latest_version: migration.latest_version,
    versions_sha256: createHash("sha256").update(versions.join("\n"), "utf8").digest("hex"),
  },
}), { encoding: "utf8", flag: "wx", mode: 0o400 });
chmodSync(output, 0o400);
NODE
}

restore_drill_validate_manifest() {
  local directory="$1" max_age_seconds="$2"
  RESTORE_DRILL_DIRECTORY="$directory" RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS="$max_age_seconds" node --input-type=module - <<'NODE'
import { readFileSync } from "node:fs";
import { join } from "node:path";

const manifest = JSON.parse(readFileSync(join(process.env.RESTORE_DRILL_DIRECTORY, "manifest.json"), "utf8"));
const maxAgeSeconds = Number(process.env.RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS);
const requiredPayloadFiles = [
  "manifest.json", "roles.sql", "schema.sql", "data.sql", "checksums.json",
  "storage.tar.gz", "storage-manifest.json", "migration-history/index.json",
];
const countedTables = ["draw_results", "draw_result_tiers", "profiles", "draw_games"];
const excludedTables = [
  "public.app_releases", "public.audit_logs", "public.backup_catalog", "public.connection_profiles_meta",
  "public.migration_jobs", "public.restore_jobs",
];
const hasExactMembers = (actual, expected) =>
  Array.isArray(actual) && actual.length === expected.length && new Set(actual).size === actual.length && expected.every((value) => actual.includes(value));
if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1) process.exit(1);
if (
  !manifest ||
  manifest.backup_format_version !== "1.0.0" ||
  manifest.live_restore_safe !== true ||
  manifest.restore_profile !== "runtime_live_v1" ||
  manifest.includes_roles !== false ||
  manifest.includes_schema !== true ||
  manifest.includes_data !== true ||
  manifest.includes_storage !== true ||
  manifest.storage_bucket_scope !== "all_except_backups" ||
  manifest.checksums?.file !== "checksums.json" ||
  manifest.checksums?.algorithm !== "sha256" ||
  manifest.storage?.archive_file !== "storage.tar.gz" ||
  manifest.storage?.manifest_file !== "storage-manifest.json" ||
  manifest.migration_history?.index_file !== "migration-history/index.json" ||
  !Number.isSafeInteger(manifest.migration_history?.count) ||
  manifest.migration_history.count < 0 ||
  !hasExactMembers(manifest.excluded_tables, excludedTables) ||
  !Array.isArray(manifest.required_files) ||
  requiredPayloadFiles.some((file) => !manifest.required_files.includes(file))
) process.exit(1);
if (typeof manifest.created_at !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(manifest.created_at)) process.exit(1);
const createdAt = Date.parse(manifest.created_at);
const age = Date.now() - createdAt;
if (!Number.isFinite(createdAt) || age < 0 || age > maxAgeSeconds * 1000) process.exit(1);
if (!manifest.record_counts || typeof manifest.record_counts !== "object" || Array.isArray(manifest.record_counts)) process.exit(1);
for (const table of countedTables) {
  if (!Number.isSafeInteger(manifest.record_counts[table]) || manifest.record_counts[table] < 0) process.exit(1);
}
NODE
}

restore_drill_validate_migration_history() {
  local directory="$1" max_archive_files="${2:-4096}"
  RESTORE_DRILL_DIRECTORY="$directory" RESTORE_DRILL_MAX_ARCHIVE_FILES="$max_archive_files" node --input-type=module - <<'NODE'
import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const directory = resolve(process.env.RESTORE_DRILL_DIRECTORY);
const maxArchiveFiles = Number(process.env.RESTORE_DRILL_MAX_ARCHIVE_FILES);
const migrationDirectory = resolve(directory, "migration-history");
const migrationDirectoryRelative = relative(directory, migrationDirectory);
const hashFile = async (path) => {
  const hash = createHash("sha256");
  await pipeline(
    createReadStream(path),
    new Writable({
      write(chunk, _encoding, callback) {
        hash.update(chunk);
        callback();
      },
    }),
  );
  return hash.digest("hex");
};
if (!Number.isSafeInteger(maxArchiveFiles) || maxArchiveFiles < 11 || migrationDirectoryRelative !== "migration-history" || !lstatSync(migrationDirectory).isDirectory()) process.exit(1);

const manifest = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
const expectedCount = manifest?.migration_history?.count;
if (!Number.isSafeInteger(expectedCount) || expectedCount < 0 || expectedCount + 11 > maxArchiveFiles) process.exit(1);

let projectFiles;
try {
  projectFiles = readdirSync(resolve(process.cwd(), "supabase", "migrations"), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort();
} catch {
  process.exit(1);
}
if (projectFiles.length === 0 || expectedCount !== projectFiles.length) process.exit(1);

const checksums = JSON.parse(readFileSync(join(directory, "checksums.json"), "utf8"));
if ((checksums.files ?? []).filter((entry) => entry?.path === "migration-history/index.json").length !== 1) process.exit(1);

const index = JSON.parse(readFileSync(join(migrationDirectory, "index.json"), "utf8"));
if (
  typeof index?.created_at !== "string" ||
  !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(index.created_at) ||
  !Array.isArray(index.migrations) ||
  index.migrations.length !== expectedCount
) process.exit(1);
const migrationFiles = readdirSync(migrationDirectory, { withFileTypes: true });
if (migrationFiles.some((entry) => !entry.isFile() || (entry.name !== "index.json" && !/^[^/]+\.sql$/.test(entry.name)))) process.exit(1);
const archiveFiles = migrationFiles.filter((entry) => entry.name.endsWith(".sql")).map((entry) => entry.name).sort();
const indexedFiles = new Set();

for (const entry of index.migrations) {
  if (!entry || typeof entry.file !== "string" || !/^[^/]+\.sql$/.test(entry.file) || typeof entry.checksum_sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(entry.checksum_sha256) || indexedFiles.has(entry.file)) process.exit(1);
  indexedFiles.add(entry.file);
  const path = resolve(migrationDirectory, entry.file);
  if (relative(migrationDirectory, path) !== entry.file || !lstatSync(path).isFile()) process.exit(1);
  const actual = await hashFile(path);
  if (!timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(entry.checksum_sha256, "hex"))) process.exit(1);
}

if (archiveFiles.length !== indexedFiles.size || archiveFiles.some((file) => !indexedFiles.has(file))) process.exit(1);
if (projectFiles.length !== archiveFiles.length || projectFiles.some((file, index) => file !== archiveFiles[index])) process.exit(1);
for (const file of projectFiles) {
  const projectChecksum = await hashFile(resolve(process.cwd(), "supabase", "migrations", file));
  const archiveChecksum = await hashFile(resolve(migrationDirectory, file));
  if (!timingSafeEqual(Buffer.from(projectChecksum, "hex"), Buffer.from(archiveChecksum, "hex"))) process.exit(1);
}
if (manifest.migration_history.latest_version !== undefined && manifest.migration_history.latest_version !== archiveFiles.at(-1)?.replace(/\.sql$/, "")) process.exit(1);
NODE
}

restore_drill_record_counts() {
  local directory="$1"
  RESTORE_DRILL_DIRECTORY="$directory" node --input-type=module - <<'NODE'
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const manifestPath = join(process.env.RESTORE_DRILL_DIRECTORY, "manifest.json");
if (!existsSync(manifestPath)) process.exit(0);
const recordCounts = JSON.parse(readFileSync(manifestPath, "utf8")).record_counts;
  if (!recordCounts || typeof recordCounts !== "object" || Array.isArray(recordCounts)) process.exit(1);
  for (const table of ["draw_results", "draw_result_tiers", "profiles", "draw_games"]) {
    const count = recordCounts[table];
  if (!Number.isSafeInteger(count) || count < 0) process.exit(1);
  process.stdout.write(`${table}\t${count}\n`);
}
NODE
}
