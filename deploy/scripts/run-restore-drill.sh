#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
PROJECT_ROOT="$(cd "${DEPLOY_DIR}/.." && pwd -P)"
source "${SCRIPT_DIR}/lib/backup-health.sh"
ENV_FILE="${DEPLOY_DIR}/.env"
RUN_ENV_FILE=""
RUN_ID=""
SCRATCH_TMP_DIR=""
AUDIT_OUTBOX_FILE=""
AUDIT_OUTBOX_DIR=""
INSTANCE_PROJECT_NAME=""
RESTORE_DRILL_WORK_ROOT=""
RESTORE_DRILL_WORKER_UID=""
RESTORE_DRILL_WORKER_GID=""
WORK_PARENT=""
WORK_DIR=""
DATA_ROOT=""
BACKUP_HEALTH_FILE=""
CURRENT_STAGE="preflight"
BACKUP_ID_HASH=""
STARTED_AT_MS=0
START_REPORT_ATTEMPTED=false
START_REPORT_SENT=false
TERMINAL_REPORT_SENT=false
OUTBOX_REMOVED=false
DESIRED_TERMINAL_STATUS=""
OUTBOX_CLEANUP_RESULT=pending
TERMINAL_DURATION_MS=""
RESTORE_DRILL_TIMEOUT_SECONDS=""
RESTORE_DRILL_CLEANUP_TIMEOUT_SECONDS=30
RESTORE_DRILL_POSTGRES_SOURCE_IMAGE="supabase/postgres:15.8.1.085"
RESTORE_DRILL_API_IMAGE_ID=""
RESTORE_DRILL_POSTGRES_IMAGE_ID=""

usage() {
  printf '%s\n' 'usage: run-restore-drill.sh --confirm-scratch|--recover-scratch' >&2
}

die() {
  printf '%s\n' "$1" >&2
  exit 1
}

read_env_value() {
  local key="$1" line value="" found=false
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in
      "$key"=*)
        [ "$found" = false ] || return 2
        value="${line#*=}"
        case "$value" in
          \"*\") value="${value#\"}"; value="${value%\"}" ;;
          \'*\') value="${value#\'}"; value="${value%\'}" ;;
        esac
        found=true
        ;;
    esac
  done < "$ENV_FILE"
  [ "$found" = true ] || return 1
  printf '%s' "$value"
}

resolve_config_value() {
  local key="$1" fallback="$2" value
  if [ -n "${!key-}" ]; then
    printf '%s' "${!key}"
    return 0
  fi
  if value="$(read_env_value "$key" 2>/dev/null)" && [ -n "$value" ]; then
    printf '%s' "$value"
    return 0
  fi
  printf '%s' "$fallback"
}

resolve_trusted_config_value() {
  local value
  value="$(read_env_value "$1" 2>/dev/null)" && [ -n "$value" ] && { printf '%s' "$value"; return 0; }
  printf '%s' "$2"
}

require_trusted_config_value() {
  local value
  value="$(read_env_value "$1" 2>/dev/null)" && [ -n "$value" ] || die "Brak wymaganej wartości $1 w deploy/.env"
  printf '%s' "$value"
}

require_positive_integer() {
  [[ "$2" =~ ^[1-9][0-9]*$ ]] || die "$1 musi być dodatnią liczbą całkowitą"
}

resolve_restore_drill_base_inputs() {
  INSTANCE_PROJECT_NAME="$(resolve_trusted_config_value "COMPOSE_PROJECT_NAME" "admincore")"
  RESTORE_DRILL_WORK_ROOT="$(resolve_trusted_config_value "RESTORE_DRILL_WORK_ROOT" "/var/tmp/predikta-restore-drill")"
  DATA_ROOT="$(resolve_trusted_config_value "DATA_ROOT" "./volumes")"
  RESTORE_DRILL_WORKER_UID="$(resolve_trusted_config_value "RESTORE_DRILL_WORKER_UID" "1000")"
  RESTORE_DRILL_WORKER_GID="$(resolve_trusted_config_value "RESTORE_DRILL_WORKER_GID" "1000")"
  RESTORE_DRILL_TIMEOUT_SECONDS="$(resolve_trusted_config_value "RESTORE_DRILL_TIMEOUT_SECONDS" "3600")"
  [[ "$INSTANCE_PROJECT_NAME" =~ ^[a-z0-9][a-z0-9_-]*$ ]] && [ "${#INSTANCE_PROJECT_NAME}" -le 39 ] || die 'COMPOSE_PROJECT_NAME zawiera niedozwolone znaki'
  require_positive_integer "RESTORE_DRILL_WORKER_UID" "$RESTORE_DRILL_WORKER_UID"
  require_positive_integer "RESTORE_DRILL_WORKER_GID" "$RESTORE_DRILL_WORKER_GID"
  require_positive_integer "RESTORE_DRILL_TIMEOUT_SECONDS" "$RESTORE_DRILL_TIMEOUT_SECONDS"
  [ "$RESTORE_DRILL_TIMEOUT_SECONDS" -le 14400 ] || die 'RESTORE_DRILL_TIMEOUT_SECONDS jest poza zakresem'
  local data_root
  data_root="$DATA_ROOT"
  [[ "$data_root" = /* ]] || data_root="${DEPLOY_DIR}/${data_root}"
  data_root="$(realpath -m -- "$data_root")"
  DATA_ROOT="$data_root"
  BACKUP_HEALTH_FILE="${data_root}/backup-health/backup-health.state"
  AUDIT_OUTBOX_DIR="$(realpath -m -- "$data_root")/backup-health/restore-drill-outbox/$INSTANCE_PROJECT_NAME"
}

prepare_audit_outbox_dir() {
  local owner mode
  if [ -e "$AUDIT_OUTBOX_DIR" ]; then
    [ -d "$AUDIT_OUTBOX_DIR" ] && [ ! -L "$AUDIT_OUTBOX_DIR" ] || die 'Katalog outboxa audytu restore drillu jest niebezpieczny'
  else
    (umask 077 && mkdir -p -- "$AUDIT_OUTBOX_DIR") || die 'Nie można utworzyć katalogu outboxa audytu restore drillu'
  fi
  owner="$(stat -c '%u' "$AUDIT_OUTBOX_DIR")"
  mode="$(stat -c '%a' "$AUDIT_OUTBOX_DIR")"
  [ "$owner" = "$(id -u)" ] && [ "$mode" = "700" ] || die 'Katalog outboxa audytu restore drillu musi należeć do bieżącego użytkownika i mieć tryb 0700'
}

assert_private_audit_outbox_dir() {
  [ -d "$AUDIT_OUTBOX_DIR" ] && [ ! -L "$AUDIT_OUTBOX_DIR" ] && [ "$(stat -c '%u' "$AUDIT_OUTBOX_DIR")" = "$(id -u)" ] && [ "$(stat -c '%a' "$AUDIT_OUTBOX_DIR")" = "700" ]
}

resolve_restore_drill_compose_inputs() {
  POSTGRES_PORT="$(resolve_trusted_config_value "POSTGRES_PORT" "5432")"
  JWT_EXPIRY="$(resolve_trusted_config_value "JWT_EXPIRY" "3600")"
  ADMINCORE_API_IMAGE="$(resolve_trusted_config_value "ADMINCORE_API_IMAGE" "admincore-api:local")"
  RESTORE_DRILL_MAX_ARCHIVE_BYTES="$(resolve_trusted_config_value "RESTORE_DRILL_MAX_ARCHIVE_BYTES" "10737418240")"
  RESTORE_DRILL_MAX_DECOMPRESSED_BYTES="$(resolve_trusted_config_value "RESTORE_DRILL_MAX_DECOMPRESSED_BYTES" "21474836480")"
  RESTORE_DRILL_MAX_ARCHIVE_FILES="$(resolve_trusted_config_value "RESTORE_DRILL_MAX_ARCHIVE_FILES" "4096")"
  RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS="$(resolve_trusted_config_value "RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS" "604800")"
  RESTORE_DRILL_WORK_RESERVE_BYTES="$(resolve_trusted_config_value "RESTORE_DRILL_WORK_RESERVE_BYTES" "67108864")"
  RESTORE_DRILL_PAYLOAD_TMPFS_BYTES="$(resolve_trusted_config_value "RESTORE_DRILL_PAYLOAD_TMPFS_BYTES" "2147483648")"
  RESTORE_DRILL_POSTGRES_TMPFS_BYTES="$(resolve_trusted_config_value "RESTORE_DRILL_POSTGRES_TMPFS_BYTES" "8589934592")"
  S3_BACKUP_REGION="$(resolve_trusted_config_value "S3_BACKUP_REGION" "us-east-1")"
  BACKUP_ENCRYPTION_KEY="$(require_trusted_config_value "BACKUP_ENCRYPTION_KEY")"
  BACKUP_SIGNING_KEY="$(require_trusted_config_value "BACKUP_SIGNING_KEY")"
  S3_BACKUP_ENDPOINT="$(require_trusted_config_value "S3_BACKUP_ENDPOINT")"
  S3_BACKUP_BUCKET="$(require_trusted_config_value "S3_BACKUP_BUCKET")"
  S3_BACKUP_ACCESS_KEY="$(require_trusted_config_value "S3_BACKUP_ACCESS_KEY")"
  S3_BACKUP_SECRET_KEY="$(require_trusted_config_value "S3_BACKUP_SECRET_KEY")"
  require_positive_integer "POSTGRES_PORT" "$POSTGRES_PORT"
  [ "$POSTGRES_PORT" -le 65535 ] || die 'POSTGRES_PORT jest poza zakresem'
  require_positive_integer "JWT_EXPIRY" "$JWT_EXPIRY"
  require_positive_integer "RESTORE_DRILL_MAX_ARCHIVE_BYTES" "$RESTORE_DRILL_MAX_ARCHIVE_BYTES"
  require_positive_integer "RESTORE_DRILL_MAX_DECOMPRESSED_BYTES" "$RESTORE_DRILL_MAX_DECOMPRESSED_BYTES"
  require_positive_integer "RESTORE_DRILL_MAX_ARCHIVE_FILES" "$RESTORE_DRILL_MAX_ARCHIVE_FILES"
  require_positive_integer "RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS" "$RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS"
  require_positive_integer "RESTORE_DRILL_WORK_RESERVE_BYTES" "$RESTORE_DRILL_WORK_RESERVE_BYTES"
  require_positive_integer "RESTORE_DRILL_PAYLOAD_TMPFS_BYTES" "$RESTORE_DRILL_PAYLOAD_TMPFS_BYTES"
  require_positive_integer "RESTORE_DRILL_POSTGRES_TMPFS_BYTES" "$RESTORE_DRILL_POSTGRES_TMPFS_BYTES"
  [[ "$ADMINCORE_API_IMAGE" =~ ^[A-Za-z0-9][A-Za-z0-9._/:@-]*$ ]] || die 'ADMINCORE_API_IMAGE zawiera niedozwolone znaki'
  [[ "$S3_BACKUP_REGION" =~ ^[A-Za-z0-9-]+$ ]] || die 'S3_BACKUP_REGION zawiera niedozwolone znaki'
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Brak wymaganej komendy: $1"
}

run_with_deadline() {
  local now remaining
  local -a timeout_options=(--signal=KILL)
  now="$(date +%s)"
  remaining=$((DEADLINE_EPOCH - now))
  [ "$remaining" -gt 0 ] || return 124
  timeout "${timeout_options[@]}" "${remaining}s" "$@"
}

run_cleanup_command() {
  timeout --foreground --kill-after=30s --signal=TERM "${RESTORE_DRILL_CLEANUP_TIMEOUT_SECONDS}s" "$@"
}

collect_cleanup_resource_ids() {
  local -n output="$1"
  local result
  shift
  output=()
  result="$(run_cleanup_command docker "$@")" || return 1
  [ -z "$result" ] || mapfile -t output <<< "$result"
}

assert_admincore_archive_crypto_cli() {
  local image="$1"
  # Capability probe, not a runtime worker: keep this intentionally tighter than Compose services.
  run_with_deadline docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges:true --read-only --user node:node \
    --tmpfs /tmp:rw,noexec,nosuid,noswap,size=16m --pids-limit 32 --memory 64m --cpus 0.25 --entrypoint /bin/sh \
    "$image" -ceu ':' >/dev/null 2>&1 ||
    die "Host lub Docker nie obsługuje opcji tmpfs noswap wymaganej przez restore drill. Zaktualizuj Docker/host albo nie uruchamiaj drillu."
  run_with_deadline docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges:true --read-only --user node:node \
    --tmpfs /tmp:rw,noexec,nosuid,noswap,size=16m --pids-limit 32 --memory 64m --cpus 0.25 --entrypoint /bin/sh \
    "$image" -ceu 'test -r /app/backup-archive-crypto.js' >/dev/null 2>&1 ||
    die "Obraz admincore-api: $image nie zawiera wymaganego /app/backup-archive-crypto.js. Uruchom: docker compose --env-file deploy/.env -f deploy/compose.yaml build admincore-api; potem uruchom restore drill ponownie."
}

resolve_local_image_id() {
  local source_image="$1" image_id
  image_id="$(run_with_deadline docker image inspect --format '{{.Id}}' "$source_image")" ||
    die "Brak lokalnego obrazu: $source_image. Zbuduj lub pobierz właściwy obraz przed uruchomieniem restore drillu."
  [[ "$image_id" =~ ^sha256:[a-f0-9]{64}$ ]] || die "Obraz $source_image nie ma prawidłowego lokalnego ID sha256"
  printf '%s' "$image_id"
}

prepare_scratch_tmp_dir() {
  local owner mode
  SCRATCH_TMP_DIR="${TMPDIR:-/tmp}/predikta-restore-drill-${INSTANCE_PROJECT_NAME}"
  if [ -e "$SCRATCH_TMP_DIR" ]; then
    [ -d "$SCRATCH_TMP_DIR" ] && [ ! -L "$SCRATCH_TMP_DIR" ] || die 'Katalog tymczasowy restore drillu jest niebezpieczny'
  else
    (umask 077 && mkdir "$SCRATCH_TMP_DIR") || die 'Nie można utworzyć katalogu tymczasowego restore drillu'
  fi
  owner="$(stat -c '%u' "$SCRATCH_TMP_DIR")"
  mode="$(stat -c '%a' "$SCRATCH_TMP_DIR")"
  [ "$owner" = "$(id -u)" ] && [ "$mode" = "700" ] || die 'Katalog tymczasowy restore drillu musi należeć do bieżącego użytkownika i mieć tryb 0700'
}

path_is_within() {
  local path="$1" parent="$2"
  [ "$path" = "$parent" ] || [[ "$path" = "$parent"/* ]]
}

is_system_work_root() {
  case "$1" in
    /|/bin|/boot|/dev|/etc|/home|/lib|/lib64|/media|/mnt|/opt|/proc|/root|/run|/sbin|/srv|/sys|/tmp|/usr|/var|/var/tmp) return 0 ;;
    *) return 1 ;;
  esac
}

assert_safe_work_root() {
  local owner mode
  [ -d "$RESTORE_DRILL_WORK_ROOT" ] && [ ! -L "$RESTORE_DRILL_WORK_ROOT" ] || die 'RESTORE_DRILL_WORK_ROOT musi wskazywać istniejący katalog bez symlinków'
  owner="$(stat -c '%u' "$RESTORE_DRILL_WORK_ROOT")"
  mode="$(stat -c '%a' "$RESTORE_DRILL_WORK_ROOT")"
  [[ "$mode" =~ ^[0-7]{3,4}$ ]] && [ "$owner" = "$(id -u)" ] && (( (8#$mode & 8#022) == 0 )) ||
    die 'RESTORE_DRILL_WORK_ROOT musi należeć do bieżącego użytkownika i nie może być zapisywalny przez grupę ani innych'
}

assert_private_worker_directory() {
  local directory="$1" owner group mode
  [ -d "$directory" ] && [ ! -L "$directory" ] || die 'Katalog roboczy restore drillu jest niebezpieczny'
  owner="$(stat -c '%u' "$directory")"
  group="$(stat -c '%g' "$directory")"
  mode="$(stat -c '%a' "$directory")"
  [ "$owner" = "$RESTORE_DRILL_WORKER_UID" ] && [ "$group" = "$RESTORE_DRILL_WORKER_GID" ] && [ "$mode" = "700" ] ||
    die 'Katalog roboczy restore drillu musi należeć wyłącznie do użytkownika node i mieć tryb 0700'
}

create_private_worker_directory() {
  local directory="$1"
  if [ -e "$directory" ]; then
    [ -d "$directory" ] && [ ! -L "$directory" ] || die 'Katalog roboczy restore drillu jest niebezpieczny'
  else
    (umask 077 && mkdir -p -- "$directory") || die 'Nie można utworzyć katalogu roboczego restore drillu'
  fi
  chown "${RESTORE_DRILL_WORKER_UID}:${RESTORE_DRILL_WORKER_GID}" "$directory" ||
    die 'Nie można przypisać katalogu roboczego użytkownikowi node'
  chmod 700 "$directory" || die 'Nie można zabezpieczyć katalogu roboczego restore drillu'
  assert_private_worker_directory "$directory"
}

calculate_required_work_bytes() {
  RESTORE_DRILL_MAX_ARCHIVE_BYTES="$RESTORE_DRILL_MAX_ARCHIVE_BYTES" \
    RESTORE_DRILL_MAX_DECOMPRESSED_BYTES="$RESTORE_DRILL_MAX_DECOMPRESSED_BYTES" \
    RESTORE_DRILL_WORK_RESERVE_BYTES="$RESTORE_DRILL_WORK_RESERVE_BYTES" node --input-type=module - <<'NODE'
const maximum = BigInt(Number.MAX_SAFE_INTEGER);
const parse = (name) => {
  const raw = process.env[name] ?? "";
  if (!/^[1-9][0-9]*$/.test(raw)) process.exit(1);
  const value = BigInt(raw);
  if (value > maximum) process.exit(1);
  return value;
};

const archive = parse("RESTORE_DRILL_MAX_ARCHIVE_BYTES");
const decompressed = parse("RESTORE_DRILL_MAX_DECOMPRESSED_BYTES");
const reserve = parse("RESTORE_DRILL_WORK_RESERVE_BYTES");
const required = archive * 2n + decompressed + reserve;
if (required > maximum) process.exit(1);
process.stdout.write(String(required));
NODE
}

prepare_restore_drill_work_parent() {
  local configured_root data_root
  [[ "$RESTORE_DRILL_WORK_ROOT" = /* ]] || die 'RESTORE_DRILL_WORK_ROOT musi być ścieżką absolutną'
  [ ! -L "$RESTORE_DRILL_WORK_ROOT" ] || die 'RESTORE_DRILL_WORK_ROOT nie może być symlinkiem'
  RESTORE_DRILL_WORK_ROOT="$(realpath -e -- "$RESTORE_DRILL_WORK_ROOT")" || die 'RESTORE_DRILL_WORK_ROOT musi wskazywać istniejący katalog'
  data_root="$DATA_ROOT"
  [[ "$data_root" = /* ]] || data_root="${DEPLOY_DIR}/${data_root}"
  data_root="$(realpath -m -- "$data_root")" || die 'Nie można znormalizować DATA_ROOT'
  is_system_work_root "$RESTORE_DRILL_WORK_ROOT" && die 'RESTORE_DRILL_WORK_ROOT nie może wskazywać katalogu systemowego ani jego przodka'
  path_is_within "$RESTORE_DRILL_WORK_ROOT" "$PROJECT_ROOT" && die 'RESTORE_DRILL_WORK_ROOT musi znajdować się poza repozytorium'
  path_is_within "$RESTORE_DRILL_WORK_ROOT" "$data_root" && die 'RESTORE_DRILL_WORK_ROOT nie może wskazywać DATA_ROOT ani mountów produkcyjnych'
  path_is_within "$PROJECT_ROOT" "$RESTORE_DRILL_WORK_ROOT" && die 'RESTORE_DRILL_WORK_ROOT nie może być przodkiem repozytorium'
  path_is_within "$data_root" "$RESTORE_DRILL_WORK_ROOT" && die 'RESTORE_DRILL_WORK_ROOT nie może być przodkiem DATA_ROOT'
  assert_safe_work_root

  WORK_PARENT="$RESTORE_DRILL_WORK_ROOT/$INSTANCE_PROJECT_NAME"
  create_private_worker_directory "$WORK_PARENT"
}

assert_restore_drill_disk_space() {
  local -a df_lines
  local available_bytes
  RESTORE_DRILL_WORK_REQUIRED_BYTES="$(calculate_required_work_bytes)" || die 'Limity miejsca restore drillu są nieprawidłowe lub zbyt duże'
  mapfile -t df_lines < <(df --output=avail -B1 "$WORK_PARENT")
  [ "${#df_lines[@]}" -eq 2 ] || die 'Nie można odczytać wolnego miejsca dla restore drillu'
  available_bytes="${df_lines[1]//[[:space:]]/}"
  [[ "$available_bytes" =~ ^[0-9]+$ ]] || die 'Nie można odczytać wolnego miejsca dla restore drillu'
  if ! RESTORE_DRILL_AVAILABLE_BYTES="$available_bytes" RESTORE_DRILL_WORK_REQUIRED_BYTES="$RESTORE_DRILL_WORK_REQUIRED_BYTES" node --input-type=module - <<'NODE'
const available = BigInt(process.env.RESTORE_DRILL_AVAILABLE_BYTES);
const required = BigInt(process.env.RESTORE_DRILL_WORK_REQUIRED_BYTES);
if (available < required) process.exit(1);
NODE
  then
    die 'Brak wystarczającego miejsca na dysku dla restore drillu'
  fi
}

assert_restore_drill_memory_capacity() {
  if ! RESTORE_DRILL_POSTGRES_TMPFS_BYTES="$RESTORE_DRILL_POSTGRES_TMPFS_BYTES" \
    RESTORE_DRILL_PAYLOAD_TMPFS_BYTES="$RESTORE_DRILL_PAYLOAD_TMPFS_BYTES" node --input-type=module - <<'NODE'
import { readFileSync } from "node:fs";

const parse = (name) => {
  const raw = process.env[name] ?? "";
  if (!/^[1-9][0-9]*$/.test(raw)) process.exit(1);
  return BigInt(raw);
};
const meminfo = readFileSync("/proc/meminfo", "utf8");
const match = meminfo.match(/^MemAvailable:\s+([0-9]+)\s+kB$/m);
if (!match) process.exit(1);
const available = BigInt(match[1]) * 1024n;
const required = parse("RESTORE_DRILL_POSTGRES_TMPFS_BYTES") + parse("RESTORE_DRILL_PAYLOAD_TMPFS_BYTES");
if (available < required) process.exit(1);
NODE
  then
    die 'Brak wystarczającej pamięci hosta dla tmpfs restore drillu'
  fi
}

prepare_run_work_dir() {
  WORK_DIR="$WORK_PARENT/run-$RUN_ID"
  [ ! -e "$WORK_DIR" ] || die 'Katalog roboczy bieżącego restore drillu już istnieje'
  (umask 077 && mkdir -- "$WORK_DIR") || die 'Nie można utworzyć katalogu bieżącego restore drillu'
  chown "${RESTORE_DRILL_WORKER_UID}:${RESTORE_DRILL_WORKER_GID}" "$WORK_DIR" ||
    die 'Nie można przypisać katalogu bieżącego restore drillu użytkownikowi node'
  chmod 700 "$WORK_DIR" || die 'Nie można zabezpieczyć katalogu bieżącego restore drillu'
  assert_private_worker_directory "$WORK_DIR"
}

is_valid_run_id() {
  [[ "$1" =~ ^[a-f0-9]{32}$ ]]
}

is_valid_instance_project_name() {
  [[ "$1" =~ ^[a-z0-9][a-z0-9_-]*$ ]] && [ "${#1}" -le 39 ]
}

fsync_audit_outbox_dir() {
  node --input-type=module - "$1" <<'NODE'
import { closeSync, fsyncSync, openSync } from "node:fs";

const directory = process.argv[2];
const descriptor = openSync(directory, "r");
try {
  fsyncSync(descriptor);
} finally {
  closeSync(descriptor);
}
NODE
}

write_audit_outbox() {
  local temporary
  [ -n "$AUDIT_OUTBOX_FILE" ] || return 1
  assert_private_audit_outbox_dir || return 1
  temporary="$(mktemp "${AUDIT_OUTBOX_DIR}/.pending-audit-${RUN_ID}.tmp.XXXXXX")" || return 1
  chmod 600 "$temporary" || return 1
  INSTANCE_PROJECT_NAME="$INSTANCE_PROJECT_NAME" RUN_ID="$RUN_ID" STARTED_AT_MS="$STARTED_AT_MS" START_REPORT_ATTEMPTED="$START_REPORT_ATTEMPTED" START_REPORT_SENT="$START_REPORT_SENT" BACKUP_ID_HASH="$BACKUP_ID_HASH" CURRENT_STAGE="$CURRENT_STAGE" DESIRED_TERMINAL_STATUS="$DESIRED_TERMINAL_STATUS" OUTBOX_CLEANUP_RESULT="$OUTBOX_CLEANUP_RESULT" TERMINAL_DURATION_MS="$TERMINAL_DURATION_MS" node --input-type=module - <<'NODE' > "$temporary" || { rm -f -- "$temporary"; return 1; }
const startedAt = Number(process.env.STARTED_AT_MS);
const terminalDuration = process.env.TERMINAL_DURATION_MS === "" ? null : Number(process.env.TERMINAL_DURATION_MS);
if (!Number.isSafeInteger(startedAt) || startedAt < 0 || !(terminalDuration === null || (Number.isSafeInteger(terminalDuration) && terminalDuration >= 0 && terminalDuration <= 14_400_000))) process.exit(1);
process.stdout.write(JSON.stringify({
  version: 1,
  instance: process.env.INSTANCE_PROJECT_NAME,
  run_id: process.env.RUN_ID,
  started_at_ms: startedAt,
  start_attempted: process.env.START_REPORT_ATTEMPTED === "true",
  start_confirmed: process.env.START_REPORT_SENT === "true",
  backup_id_hash: process.env.BACKUP_ID_HASH || null,
  stage: process.env.CURRENT_STAGE,
  desired_terminal_status: process.env.DESIRED_TERMINAL_STATUS || null,
  cleanup_result: process.env.OUTBOX_CLEANUP_RESULT,
  "terminal_duration_ms":terminalDuration,
}) + "\n");
NODE
  [ -f "$temporary" ] && [ ! -L "$temporary" ] && [ "$(stat -c '%u' "$temporary")" = "$(id -u)" ] && [ "$(stat -c '%a' "$temporary")" = 600 ] || { rm -f -- "$temporary"; return 1; }
  sync -f "$temporary" && mv -f -- "$temporary" "$AUDIT_OUTBOX_FILE" && sync -f "$AUDIT_OUTBOX_FILE" && fsync_audit_outbox_dir "$AUDIT_OUTBOX_DIR"
}

assert_audit_outbox_file() {
  local file="$1" run_id="$2"
  assert_private_audit_outbox_dir && [ "$file" = "${AUDIT_OUTBOX_DIR}/pending-audit-${run_id}.json" ] && [ -f "$file" ] && [ ! -L "$file" ] && [ "$(stat -c '%u' "$file")" = "$(id -u)" ] && [ "$(stat -c '%a' "$file")" = 600 ]
}

read_audit_outbox() {
  local file="$1" run_id="$2" output
  assert_audit_outbox_file "$file" "$run_id" || return 1
  output="$(INSTANCE_PROJECT_NAME="$INSTANCE_PROJECT_NAME" EXPECTED_RUN_ID="$run_id" node --input-type=module - "$file" <<'NODE'
import { lstatSync, readFileSync } from "node:fs";
const file = process.argv[2];
const value = JSON.parse(readFileSync(file, "utf8"));
const keys = ["version", "instance", "run_id", "started_at_ms", "start_attempted", "start_confirmed", "backup_id_hash", "stage", "desired_terminal_status", "cleanup_result", "terminal_duration_ms"];
if (lstatSync(file).isSymbolicLink() || Object.keys(value).length !== keys.length || !keys.every((key) => Object.hasOwn(value, key)) || value.version !== 1 || value.instance !== process.env.INSTANCE_PROJECT_NAME || value.run_id !== process.env.EXPECTED_RUN_ID || !Number.isSafeInteger(value.started_at_ms) || value.started_at_ms < 0 || typeof value.start_attempted !== "boolean" || typeof value.start_confirmed !== "boolean" || !(value.backup_id_hash === null || /^[a-f0-9]{64}$/.test(value.backup_id_hash)) || !["preflight", "fetch", "restore", "verify", "cleanup"].includes(value.stage) || !(value.desired_terminal_status === null || ["succeeded", "failed"].includes(value.desired_terminal_status)) || !["pending", "success", "failed"].includes(value.cleanup_result) || !(value.terminal_duration_ms === null || (Number.isSafeInteger(value.terminal_duration_ms) && value.terminal_duration_ms >= 0 && value.terminal_duration_ms <= 14_400_000))) process.exit(1);
process.stdout.write([value.started_at_ms, value.start_attempted, value.start_confirmed, value.backup_id_hash ?? "", value.stage, value.desired_terminal_status ?? "", value.cleanup_result, value.terminal_duration_ms === null ? "null" : String(value.terminal_duration_ms)].join("\n"));
NODE
)" || return 1
  mapfile -t OUTBOX_VALUES <<< "$output"
  [ "${#OUTBOX_VALUES[@]}" -eq 8 ] || return 1
  OUTBOX_STARTED_AT_MS="${OUTBOX_VALUES[0]}"; OUTBOX_START_ATTEMPTED="${OUTBOX_VALUES[1]}"; OUTBOX_START_CONFIRMED="${OUTBOX_VALUES[2]}"; OUTBOX_BACKUP_ID_HASH="${OUTBOX_VALUES[3]}"; OUTBOX_STAGE="${OUTBOX_VALUES[4]}"; OUTBOX_DESIRED_TERMINAL_STATUS="${OUTBOX_VALUES[5]}"; OUTBOX_CLEANUP_RESULT="${OUTBOX_VALUES[6]}"; OUTBOX_TERMINAL_DURATION_MS="${OUTBOX_VALUES[7]}"
  [ "$OUTBOX_TERMINAL_DURATION_MS" != null ] || OUTBOX_TERMINAL_DURATION_MS=""
}

remove_audit_outbox() {
  assert_audit_outbox_file "$AUDIT_OUTBOX_FILE" "$RUN_ID" && run_cleanup_command rm -f -- "$AUDIT_OUTBOX_FILE" && fsync_audit_outbox_dir "$AUDIT_OUTBOX_DIR" && [ ! -e "$AUDIT_OUTBOX_FILE" ] || return 1
  OUTBOX_REMOVED=true
}

is_expected_current_service() {
  case "$1" in
    restore-drill-db|restore-drill-fetcher|restore-drill-runner) return 0 ;;
    *) return 1 ;;
  esac
}

is_expected_current_volume() {
  [ "$1" = "restore-drill-postgres-${RUN_ID}" ] || [ "$1" = "restore-drill-payload-${RUN_ID}" ]
}

is_expected_current_network() {
  [ "$1" = "restore-drill-scratch-${RUN_ID}" ] || [ "$1" = "restore-drill-fetch-${RUN_ID}" ]
}

assert_verified_instance_resources() {
  local id run_id labels
  local -a ids
  collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 1
  for id in "${ids[@]}"; do
    labels="$(run_cleanup_command docker inspect --format '{{ index .Config.Labels "com.predikta.restore-drill.instance" }}|{{ index .Config.Labels "com.predikta.restore-drill.run" }}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}' "$id")" || return 1
    IFS='|' read -r instance run_id project service <<< "$labels"
    is_valid_run_id "$run_id" && [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$project" = "${INSTANCE_PROJECT_NAME}_restore_drill_${run_id}" ] && { [ "$service" = restore-drill-db ] || [ "$service" = restore-drill-fetcher ] || [ "$service" = restore-drill-runner ]; } || die 'Odmowa odzyskania niezweryfikowanego kontenera restore drillu'
  done
  collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 1
  for id in "${ids[@]}"; do
    labels="$(run_cleanup_command docker volume inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}|{{ index .Labels "com.docker.compose.project" }}' "$id")" || return 1
    IFS='|' read -r name instance run_id project <<< "$labels"
    is_valid_run_id "$run_id" && [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$project" = "${INSTANCE_PROJECT_NAME}_restore_drill_${run_id}" ] && { [ "$name" = "restore-drill-postgres-${run_id}" ] || [ "$name" = "restore-drill-payload-${run_id}" ]; } || die 'Odmowa odzyskania niezweryfikowanego wolumenu restore drillu'
  done
  collect_cleanup_resource_ids ids network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 1
  for id in "${ids[@]}"; do
    labels="$(run_cleanup_command docker network inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}|{{ index .Labels "com.docker.compose.project" }}' "$id")" || return 1
    IFS='|' read -r name instance run_id project <<< "$labels"
    is_valid_run_id "$run_id" && [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$project" = "${INSTANCE_PROJECT_NAME}_restore_drill_${run_id}" ] && { [ "$name" = "restore-drill-scratch-${run_id}" ] || [ "$name" = "restore-drill-fetch-${run_id}" ]; } || die 'Odmowa odzyskania niezweryfikowanej sieci restore drillu'
  done
}

assert_scratch_db_container() {
  local -a container_ids networks mounts
  local container_id labels image mount_type mount_name mount_destination mount_source named_volume_count=0 result

  result="$(run_with_deadline docker ps -q --filter "label=com.docker.compose.project=$RUN_PROJECT" --filter "label=com.docker.compose.service=restore-drill-db")" || die 'Przekroczono deadline podczas walidacji scratch PostgreSQL'
  container_ids=()
  [ -z "$result" ] || mapfile -t container_ids <<< "$result"
  [ "${#container_ids[@]}" -eq 1 ] || die 'Wymagany jest dokładnie jeden kontener scratch PostgreSQL'
  container_id="${container_ids[0]}"
  image="$(run_with_deadline docker inspect --format '{{.Image}}' "$container_id")" || die 'Przekroczono deadline podczas inspekcji scratch PostgreSQL'
  [ "$image" = "$RESTORE_DRILL_POSTGRES_IMAGE_ID" ] || die 'Kontener scratch PostgreSQL ma nieoczekiwany obraz'
  labels="$(run_with_deadline docker inspect --format '{{ index .Config.Labels "com.predikta.restore-drill.instance" }}|{{ index .Config.Labels "com.predikta.restore-drill.run" }}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}' "$container_id")" || die 'Przekroczono deadline podczas inspekcji scratch PostgreSQL'
  [ "$labels" = "${INSTANCE_PROJECT_NAME}|${RUN_ID}|${RUN_PROJECT}|restore-drill-db" ] || die 'Kontener scratch PostgreSQL ma nieoczekiwane etykiety'
  [ "$(run_with_deadline docker inspect --format '{{json .NetworkSettings.Ports}}' "$container_id")" = "null" ] || die 'Kontener scratch PostgreSQL nie może publikować portów'

  result="$(run_with_deadline docker inspect --format '{{range .Mounts}}{{printf "%s|%s|%s|%s\n" .Type .Name .Destination .Source}}{{end}}' "$container_id")" || die 'Przekroczono deadline podczas inspekcji scratch PostgreSQL'
  mounts=()
  [ -z "$result" ] || mapfile -t mounts <<< "$result"
  for result in "${mounts[@]}"; do
    IFS='|' read -r mount_type mount_name mount_destination mount_source <<< "$result"
    case "$mount_type" in
      volume)
        [ "$mount_name" = "restore-drill-postgres-${RUN_ID}" ] && [ "$mount_destination" = "/var/lib/postgresql/data" ] || die 'Kontener scratch PostgreSQL ma nieoczekiwany wolumen'
        named_volume_count=$((named_volume_count + 1))
        ;;
      bind)
        [ "$mount_destination" != "/var/lib/postgresql/data" ] && [[ "$mount_destination" = /docker-entrypoint-initdb.d/* ]] && [[ "$mount_source" = "$DEPLOY_DIR"/supabase/db/* ]] || die 'Kontener scratch PostgreSQL ma niedozwolony mount bind'
        ;;
      *) die 'Kontener scratch PostgreSQL ma niedozwolony mount' ;;
    esac
  done
  [ "$named_volume_count" -eq 1 ] || die 'Kontener scratch PostgreSQL musi mieć dokładnie jeden wolumen PGDATA'

  result="$(run_with_deadline docker inspect --format '{{range $name, $_ := .NetworkSettings.Networks}}{{println $name}}{{end}}' "$container_id")" || die 'Przekroczono deadline podczas inspekcji scratch PostgreSQL'
  networks=()
  [ -z "$result" ] || mapfile -t networks <<< "$result"
  [ "${#networks[@]}" -eq 1 ] && [ "${networks[0]}" = "restore-drill-scratch-${RUN_ID}" ] || die 'Kontener scratch PostgreSQL ma niedozwoloną sieć'
}

assert_api_preflight_containers() {
  local result id image running instance run_id project service
  local -a container_ids
  local -A seen_services=()

  result="$(run_with_deadline docker ps -aq --filter "label=com.docker.compose.project=$RUN_PROJECT")" || die 'Przekroczono deadline podczas walidacji kontenerów preflight API'
  container_ids=()
  [ -z "$result" ] || mapfile -t container_ids <<< "$result"
  [ "${#container_ids[@]}" -eq 2 ] || die 'Preflight API wymaga dokładnie kontenerów fetchera i runnera'
  for id in "${container_ids[@]}"; do
    result="$(run_with_deadline docker inspect --format '{{.Image}}|{{.State.Running}}|{{ index .Config.Labels "com.predikta.restore-drill.instance" }}|{{ index .Config.Labels "com.predikta.restore-drill.run" }}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}' "$id")" || die 'Przekroczono deadline podczas inspekcji kontenera preflight API'
    IFS='|' read -r image running instance run_id project service <<< "$result"
    [ "$image" = "$RESTORE_DRILL_API_IMAGE_ID" ] && [ "$running" = false ] && [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$run_id" = "$RUN_ID" ] && [ "$project" = "$RUN_PROJECT" ] || die 'Kontener preflight API ma nieoczekiwany obraz, stan lub etykiety'
    case "$service" in
      restore-drill-fetcher|restore-drill-runner)
        [ -z "${seen_services[$service]+x}" ] || die 'Preflight API zawiera zduplikowaną usługę'
        seen_services["$service"]=1
        ;;
      *) die 'Preflight API zawiera nieoczekiwaną usługę' ;;
    esac
  done
  [ "${seen_services[restore-drill-fetcher]+x}" ] && [ "${seen_services[restore-drill-runner]+x}" ] || die 'Preflight API nie utworzył wymaganych usług'
}

remove_api_preflight_containers() {
  local result id
  local -a container_ids

  assert_api_preflight_containers
  result="$(run_with_deadline docker ps -aq --filter "label=com.docker.compose.project=$RUN_PROJECT")" || die 'Przekroczono deadline podczas usuwania kontenerów preflight API'
  container_ids=()
  [ -z "$result" ] || mapfile -t container_ids <<< "$result"
  [ "${#container_ids[@]}" -eq 2 ] || die 'Kontenery preflight API zmieniły się przed usunięciem'
  for id in "${container_ids[@]}"; do
    run_with_deadline docker rm -f "$id" >/dev/null || die 'Nie można usunąć kontenera preflight API'
  done
}

assert_current_run_resources() {
  local id labels instance run_id project service container_name name expected_name
  local -A seen_containers=()
  local -a ids

  collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID" || return 1
  for id in "${ids[@]}"; do
    seen_containers["$id"]=1
    labels="$(run_cleanup_command docker inspect --format '{{ index .Config.Labels "com.predikta.restore-drill.instance" }}|{{ index .Config.Labels "com.predikta.restore-drill.run" }}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}' "$id")" || return 1
    IFS='|' read -r instance run_id project service <<< "$labels"
    container_name="$(run_cleanup_command docker inspect --format '{{.Name}}' "$id")" || return 1
    [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$run_id" = "$RUN_ID" ] && [ "$project" = "$RUN_PROJECT" ] && is_expected_current_service "$service" && [[ "$container_name" = "/${RUN_PROJECT}-${service}-"* ]] || die 'Wykryto nieoznaczony lub nieoczekiwany zasób bieżącego restore drillu'
  done

  # Catch a partially created expected-name container before its labels are written.
  collect_cleanup_resource_ids ids ps -aq --filter "name=${RUN_PROJECT}-restore-drill-" || return 1
  for id in "${ids[@]}"; do
    [ -n "${seen_containers[$id]+x}" ] && continue
    labels="$(run_cleanup_command docker inspect --format '{{ index .Config.Labels "com.predikta.restore-drill.instance" }}|{{ index .Config.Labels "com.predikta.restore-drill.run" }}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}' "$id")" || return 1
    IFS='|' read -r instance run_id project service <<< "$labels"
    container_name="$(run_cleanup_command docker inspect --format '{{.Name}}' "$id")" || return 1
    [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$run_id" = "$RUN_ID" ] && [ "$project" = "$RUN_PROJECT" ] && is_expected_current_service "$service" && [[ "$container_name" = "/${RUN_PROJECT}-${service}-"* ]] || die 'Wykryto nieoznaczony lub nieoczekiwany zasób bieżącego restore drillu'
  done

  collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID" || return 1
  for id in "${ids[@]}"; do
    labels="$(run_cleanup_command docker volume inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}|{{ index .Labels "com.docker.compose.project" }}' "$id")" || return 1
    IFS='|' read -r name instance run_id project <<< "$labels"
    [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$run_id" = "$RUN_ID" ] && [ "$project" = "$RUN_PROJECT" ] && is_expected_current_volume "$name" || die 'Wykryto nieoznaczony lub nieoczekiwany zasób bieżącego restore drillu'
  done

  for expected_name in "restore-drill-postgres-${RUN_ID}" "restore-drill-payload-${RUN_ID}"; do
    collect_cleanup_resource_ids ids volume ls -q --filter "name=$expected_name" || return 1
    for id in "${ids[@]}"; do
      labels="$(run_cleanup_command docker volume inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}|{{ index .Labels "com.docker.compose.project" }}' "$id")" || return 1
      IFS='|' read -r name instance run_id project <<< "$labels"
      [ "$name" = "$expected_name" ] || continue
      [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$run_id" = "$RUN_ID" ] && [ "$project" = "$RUN_PROJECT" ] || die 'Wykryto nieoznaczony lub nieoczekiwany zasób bieżącego restore drillu'
    done
  done

  collect_cleanup_resource_ids ids network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID" || return 1
  for id in "${ids[@]}"; do
    labels="$(run_cleanup_command docker network inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}|{{ index .Labels "com.docker.compose.project" }}' "$id")" || return 1
    IFS='|' read -r name instance run_id project <<< "$labels"
    [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$run_id" = "$RUN_ID" ] && [ "$project" = "$RUN_PROJECT" ] && is_expected_current_network "$name" || die 'Wykryto nieoznaczony lub nieoczekiwany zasób bieżącego restore drillu'
  done

  for expected_name in "restore-drill-scratch-${RUN_ID}" "restore-drill-fetch-${RUN_ID}"; do
    collect_cleanup_resource_ids ids network ls -q --filter "name=$expected_name" || return 1
    for id in "${ids[@]}"; do
      labels="$(run_cleanup_command docker network inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}|{{ index .Labels "com.docker.compose.project" }}' "$id")" || return 1
      IFS='|' read -r name instance run_id project <<< "$labels"
      [ "$name" = "$expected_name" ] || continue
      [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$run_id" = "$RUN_ID" ] && [ "$project" = "$RUN_PROJECT" ] || die 'Wykryto nieoznaczony lub nieoczekiwany zasób bieżącego restore drillu'
    done
  done
}

run_restore_drill_compose() {
  run_with_deadline env -u RESTORE_DRILL_RUN_ID \
    -u RESTORE_DRILL_INSTANCE_PROJECT \
    -u RESTORE_DRILL_SCRATCH_PASSWORD \
    -u RESTORE_DRILL_SCRATCH_JWT_SECRET \
    -u RESTORE_DRILL_SCRATCH_JWT_SHA256 \
    -u RESTORE_DRILL_WORK_DIR \
    -u RESTORE_DRILL_WORKER_UID \
    -u RESTORE_DRILL_WORKER_GID \
    -u RESTORE_DRILL_MAX_ARCHIVE_BYTES \
    -u RESTORE_DRILL_MAX_DECOMPRESSED_BYTES \
    -u RESTORE_DRILL_MAX_ARCHIVE_FILES \
    -u RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS \
    -u RESTORE_DRILL_PAYLOAD_TMPFS_BYTES \
    -u RESTORE_DRILL_POSTGRES_TMPFS_BYTES \
    -u POSTGRES_PORT \
    -u POSTGRES_PASSWORD \
    -u JWT_SECRET \
    -u JWT_EXPIRY \
    -u ADMINCORE_API_IMAGE \
    -u RESTORE_DRILL_API_IMAGE_ID \
    -u RESTORE_DRILL_POSTGRES_IMAGE_ID \
    -u BACKUP_ENCRYPTION_KEY \
    -u BACKUP_SIGNING_KEY \
    -u S3_BACKUP_ENDPOINT \
    -u S3_BACKUP_BUCKET \
    -u S3_BACKUP_REGION \
    -u S3_BACKUP_ACCESS_KEY \
    -u S3_BACKUP_SECRET_KEY \
    -u RESTORE_DRILL_REPORT_TOKEN \
    docker compose --project-name "$RUN_PROJECT" --env-file "$ENV_FILE" --env-file "$RUN_ENV_FILE" \
      -f "${DEPLOY_DIR}/compose.restore-drill.yaml" "$@"
}

assert_resolved_compose_config() {
  run_restore_drill_compose config --format json | node --input-type=module -e '
let input = "";
process.stdin.on("data", (chunk) => { input += chunk; });
process.stdin.on("end", () => {
  try {
    const config = JSON.parse(input);
    const expected = {
      runId: process.env.RESTORE_DRILL_EXPECTED_RUN_ID,
      instance: process.env.RESTORE_DRILL_EXPECTED_INSTANCE,
      project: process.env.RESTORE_DRILL_EXPECTED_PROJECT,
      workDir: process.env.RESTORE_DRILL_EXPECTED_WORK_DIR,
      password: process.env.RESTORE_DRILL_EXPECTED_PASSWORD,
      jwtSecret: process.env.RESTORE_DRILL_EXPECTED_JWT_SECRET,
      jwtSha256: process.env.RESTORE_DRILL_EXPECTED_JWT_SHA256,
      apiImage: process.env.RESTORE_DRILL_EXPECTED_API_IMAGE,
      postgresImage: process.env.RESTORE_DRILL_EXPECTED_POSTGRES_IMAGE,
      postgresPort: process.env.RESTORE_DRILL_EXPECTED_POSTGRES_PORT,
      jwtExpiry: process.env.RESTORE_DRILL_EXPECTED_JWT_EXPIRY,
      maxArchiveBytes: process.env.RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_BYTES,
      maxDecompressedBytes: process.env.RESTORE_DRILL_EXPECTED_MAX_DECOMPRESSED_BYTES,
      maxArchiveFiles: process.env.RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_FILES,
      maxBackupAgeSeconds: process.env.RESTORE_DRILL_EXPECTED_MAX_BACKUP_AGE_SECONDS,
      payloadTmpfsBytes: process.env.RESTORE_DRILL_EXPECTED_PAYLOAD_TMPFS_BYTES,
      postgresTmpfsBytes: process.env.RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES,
      workerUid: process.env.RESTORE_DRILL_EXPECTED_WORKER_UID,
      workerGid: process.env.RESTORE_DRILL_EXPECTED_WORKER_GID,
    };
    const services = config.services ?? {};
    const volumes = config.volumes ?? {};
    const networks = config.networks ?? {};
    const expectedServices = ["restore-drill-db", "restore-drill-fetcher", "restore-drill-runner"];
    const keys = Object.keys(services).sort();
    const exact = (actual, expected) => actual.length === expected.length && actual.every((value, index) => value === expected[index]);
    const hasNetwork = (service, name) => Object.keys(service.networks ?? {}).length === 1 && Object.hasOwn(service.networks ?? {}, name);
    const mount = (service, source, target, readOnly) => (service.volumes ?? []).find((entry) => entry.source === source && entry.target === target && (entry.read_only ?? false) === readOnly);
    const labels = (service) => service.labels ?? {};
    const hasRunLabels = (service) => labels(service)["com.predikta.restore-drill.run"] === expected.runId && labels(service)["com.predikta.restore-drill.instance"] === expected.instance;
    const hardened = (service) => service.read_only === true && service.cap_drop?.includes("ALL") && service.security_opt?.includes("no-new-privileges:true");
    const db = services["restore-drill-db"];
    const fetcher = services["restore-drill-fetcher"];
    const runner = services["restore-drill-runner"];
    const runnerEnvironment = Object.keys(runner?.environment ?? {});
    const fetcherEnvironment = Object.keys(fetcher?.environment ?? {});
    const scriptsDirectory = process.env.RESTORE_DRILL_DEPLOY_DIR + "/scripts";
    const dbMounts = db?.volumes ?? [];
    const dbHasOnlyScratchMounts = dbMounts.filter((entry) => entry.type === "volume").length === 1 && mount(db, "restore-drill-postgres", "/var/lib/postgresql/data", false) && dbMounts.every((entry) => (entry.type === "volume" && entry.source === "restore-drill-postgres") || (entry.type === "bind" && entry.target?.startsWith("/docker-entrypoint-initdb.d/") && entry.source?.startsWith(process.env.RESTORE_DRILL_DEPLOY_DIR + "/supabase/db/")));
    const payloadOptions = new Set(String(volumes["restore-drill-payload"]?.driver_opts?.o ?? "").split(","));
    const expectedPayloadOptions = new Set([`size=${expected.payloadTmpfsBytes}`, "mode=0700", `uid=${expected.workerUid}`, `gid=${expected.workerGid}`, "noswap"]);
    const postgresOptions = new Set(String(volumes["restore-drill-postgres"]?.driver_opts?.o ?? "").split(","));
    const expectedPostgresOptions = new Set([`size=${expected.postgresTmpfsBytes}`, "mode=0700", "noswap"]);
    if (
      !exact(keys, expectedServices) || !db || !fetcher || !runner ||
      config.name !== expected.project ||
       db.image !== expected.postgresImage || !hasRunLabels(db) || db.environment?.POSTGRES_PORT !== expected.postgresPort || String(db.environment?.JWT_EXP) !== expected.jwtExpiry || db.environment?.POSTGRES_PASSWORD !== expected.password || db.environment?.JWT_SECRET !== expected.jwtSecret || !db.command?.includes(`predikta.restore_drill_run_id=${expected.runId}`) || !db.command?.includes(`predikta.restore_drill_jwt_sha256=${expected.jwtSha256}`) || !db.command?.includes(`predikta.restore_drill_jwt_exp=${expected.jwtExpiry}`) || db.environment?.["RESTORE_DRILL_RUN_ID"] !== undefined || (db.ports?.length ?? 0) !== 0 || !hasNetwork(db, "restore-drill-scratch") || !dbHasOnlyScratchMounts || db.pids_limit !== 256 || Number(db.mem_limit) !== 2147483648 || db.cpus !== 2 || networks["restore-drill-scratch"]?.name !== `restore-drill-scratch-${expected.runId}` || networks["restore-drill-scratch"]?.internal !== true || networks["restore-drill-fetch"]?.name !== `restore-drill-fetch-${expected.runId}` ||
      volumes["restore-drill-postgres"]?.name !== `restore-drill-postgres-${expected.runId}` || !hasRunLabels(volumes["restore-drill-postgres"]) || volumes["restore-drill-postgres"]?.driver !== "local" || volumes["restore-drill-postgres"]?.driver_opts?.type !== "tmpfs" || volumes["restore-drill-postgres"]?.driver_opts?.device !== "tmpfs" || !exact([...postgresOptions].sort(), [...expectedPostgresOptions].sort()) || volumes["restore-drill-payload"]?.name !== `restore-drill-payload-${expected.runId}` || !hasRunLabels(volumes["restore-drill-payload"]) || !hasRunLabels(networks["restore-drill-scratch"]) || !hasRunLabels(networks["restore-drill-fetch"]) ||
      volumes["restore-drill-payload"]?.driver_opts?.type !== "tmpfs" || volumes["restore-drill-payload"]?.driver_opts?.device !== "tmpfs" || !exact([...payloadOptions].sort(), [...expectedPayloadOptions].sort()) ||
       !hardened(fetcher) || fetcher.image !== expected.apiImage || fetcher.user !== `${expected.workerUid}:${expected.workerGid}` || !hasRunLabels(fetcher) || fetcher.environment?.RESTORE_DRILL_RUN_ID !== expected.runId || String(fetcher.environment?.RESTORE_DRILL_MAX_ARCHIVE_BYTES) !== expected.maxArchiveBytes || String(fetcher.environment?.RESTORE_DRILL_MAX_DECOMPRESSED_BYTES) !== expected.maxDecompressedBytes || String(fetcher.environment?.RESTORE_DRILL_MAX_ARCHIVE_FILES) !== expected.maxArchiveFiles || String(fetcher.environment?.RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS) !== expected.maxBackupAgeSeconds || fetcher.pids_limit !== 128 || Number(fetcher.mem_limit) !== 805306368 || fetcher.cpus !== 1 || !hasNetwork(fetcher, "restore-drill-fetch") || !mount(fetcher, "restore-drill-payload", "/payload", false) || !mount(fetcher, expected.workDir, "/work", false) || !mount(fetcher, scriptsDirectory, "/app/deploy/scripts", true) || fetcherEnvironment.some((key) => key.startsWith("POSTGRES_")) ||
       !hardened(runner) || runner.image !== expected.apiImage || runner.user !== `${expected.workerUid}:${expected.workerGid}` || !hasRunLabels(runner) || runner.environment?.RESTORE_DRILL_RUN_ID !== expected.runId || String(runner.environment?.POSTGRES_PORT) !== expected.postgresPort || runner.environment?.POSTGRES_PASSWORD !== expected.password || runner.pids_limit !== 128 || Number(runner.mem_limit) !== 805306368 || runner.cpus !== 1 || !hasNetwork(runner, "restore-drill-scratch") || !mount(runner, "restore-drill-payload", "/payload", true) || !mount(runner, scriptsDirectory, "/app/deploy/scripts", true) || runnerEnvironment.some((key) => /^(S3_|BACKUP_|RESTORE_DRILL_REPORT_TOKEN$)/.test(key))
    ) process.exit(1);
  } catch {
    process.exit(1);
  }
});
' >/dev/null || die 'Renderowana konfiguracja Compose restore drillu jest niebezpieczna'
}

assert_verified_work_dirs() {
  local directory run_id
  assert_private_worker_directory "$RESTORE_DRILL_WORK_ROOT"
  assert_private_worker_directory "$WORK_PARENT"
  shopt -s nullglob
  for directory in "$WORK_PARENT"/run-*; do
    run_id="${directory##*/run-}"
    is_valid_run_id "$run_id" || die 'Odmowa usunięcia niezweryfikowanego katalogu roboczego restore drillu'
    [ -d "$directory" ] && [ ! -L "$directory" ] || die 'Odmowa usunięcia niezweryfikowanego katalogu roboczego restore drillu'
    assert_private_worker_directory "$directory"
  done
  shopt -u nullglob
}

has_instance_orphans() {
  local files=("$SCRATCH_TMP_DIR"/run-*.env) outbox_files=("$AUDIT_OUTBOX_DIR"/pending-audit-*.json) work_dirs=("$WORK_PARENT"/run-*)
  local -a ids
  shopt -s nullglob
  files=("$SCRATCH_TMP_DIR"/run-*.env)
  outbox_files=("$AUDIT_OUTBOX_DIR"/pending-audit-*.json)
  work_dirs=("$WORK_PARENT"/run-*)
  shopt -u nullglob
  collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 2
  [ "${#ids[@]}" -gt 0 ] ||
    { collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 2; [ "${#ids[@]}" -gt 0 ]; } ||
    { collect_cleanup_resource_ids ids network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 2; [ "${#ids[@]}" -gt 0 ]; } ||
    [ "${#files[@]}" -gt 0 ] ||
    [ "${#outbox_files[@]}" -gt 0 ] ||
    [ "${#work_dirs[@]}" -gt 0 ]
}

assert_verified_env_files() {
  local file
  shopt -s nullglob
  for file in "$SCRATCH_TMP_DIR"/run-*.env; do
    [ -f "$file" ] && [ ! -L "$file" ] && [ "$(stat -c '%u' "$file")" = "$(id -u)" ] && [ "$(stat -c '%a' "$file")" = "600" ] || die 'Odmowa usunięcia niezweryfikowanego pliku środowiska restore drillu'
  done
  shopt -u nullglob
}

assert_verified_audit_outbox_files() {
  local file run_id
  assert_private_audit_outbox_dir || die 'Odmowa odzyskania niezweryfikowanego katalogu outboxa audytu restore drillu'
  shopt -s nullglob
  for file in "$AUDIT_OUTBOX_DIR"/pending-audit-*.json; do
    run_id="${file##*/pending-audit-}"
    run_id="${run_id%.json}"
    is_valid_run_id "$run_id" && read_audit_outbox "$file" "$run_id" || die 'Odmowa odzyskania niezweryfikowanego markera audytu restore drillu'
  done
  shopt -u nullglob
}

remove_verified_instance_resources() {
  local id file directory cleanup_failed=false
  local -a ids
  assert_verified_instance_resources
  assert_verified_env_files
  assert_verified_audit_outbox_files
  assert_verified_work_dirs
  collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || cleanup_failed=true
  for id in "${ids[@]}"; do run_cleanup_command docker rm -f "$id" >/dev/null 2>&1 || cleanup_failed=true; done
  collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || cleanup_failed=true
  for id in "${ids[@]}"; do run_cleanup_command docker volume rm -f "$id" >/dev/null 2>&1 || cleanup_failed=true; done
  collect_cleanup_resource_ids ids network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || cleanup_failed=true
  for id in "${ids[@]}"; do run_cleanup_command docker network rm "$id" >/dev/null 2>&1 || cleanup_failed=true; done
  shopt -s nullglob
  for file in "$SCRATCH_TMP_DIR"/run-*.env; do
    run_cleanup_command rm -f -- "$file" || cleanup_failed=true
  done
  shopt -u nullglob
  shopt -s nullglob
  for directory in "$WORK_PARENT"/run-*; do
    run_cleanup_command rm -rf -- "$directory" || cleanup_failed=true
  done
  shopt -u nullglob
  [ "$cleanup_failed" = false ]
}

remove_current_run_resources() {
  local id cleanup_failed=false
  local -a ids
  assert_current_run_resources
  collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID" || cleanup_failed=true
  for id in "${ids[@]}"; do run_cleanup_command docker rm -f "$id" >/dev/null 2>&1 || cleanup_failed=true; done
  collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID" || cleanup_failed=true
  for id in "${ids[@]}"; do run_cleanup_command docker volume rm -f "$id" >/dev/null 2>&1 || cleanup_failed=true; done
  collect_cleanup_resource_ids ids network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID" || cleanup_failed=true
  for id in "${ids[@]}"; do run_cleanup_command docker network rm "$id" >/dev/null 2>&1 || cleanup_failed=true; done
  [ -z "$WORK_DIR" ] || [ ! -e "$WORK_DIR" ] || { assert_private_worker_directory "$WORK_DIR" && run_cleanup_command rm -rf -- "$WORK_DIR"; } || cleanup_failed=true
  [ -z "$RUN_ENV_FILE" ] || [ ! -e "$RUN_ENV_FILE" ] || run_cleanup_command rm -f -- "$RUN_ENV_FILE" || cleanup_failed=true
  [ "$cleanup_failed" = false ]
}

assert_current_run_removed() {
  local -a ids
  collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID" || return 1
  [ "${#ids[@]}" -eq 0 ] || return 1
  collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID" || return 1
  [ "${#ids[@]}" -eq 0 ] || return 1
  collect_cleanup_resource_ids ids network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID" || return 1
  [ "${#ids[@]}" -eq 0 ] || return 1
  [ -z "$RUN_ENV_FILE" ] || [ ! -e "$RUN_ENV_FILE" ] || return 1
  [ -z "$WORK_DIR" ] || [ ! -e "$WORK_DIR" ] || return 1
}

assert_expected_prefix_resources_are_verified() {
  local id metadata name instance run_id project service
  local -a ids

  collect_cleanup_resource_ids ids ps -aq --filter "name=${INSTANCE_PROJECT_NAME}_restore_drill_" || return 1
  for id in "${ids[@]}"; do
    metadata="$(run_cleanup_command docker inspect --format '{{.Name}}|{{ index .Config.Labels "com.predikta.restore-drill.instance" }}|{{ index .Config.Labels "com.predikta.restore-drill.run" }}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}' "$id")" || return 1
    IFS='|' read -r name instance run_id project service <<< "$metadata"
    is_valid_instance_project_name "$instance" && is_valid_run_id "$run_id" && [ "$project" = "${instance}_restore_drill_${run_id}" ] && is_expected_current_service "$service" && [[ "$name" = "/${project}-${service}-"* ]] || { printf '%s\n' 'Odmowa potwierdzenia zasobu restore drillu o oczekiwanym prefiksie' >&2; return 1; }
    [ "$instance" != "$INSTANCE_PROJECT_NAME" ] || return 1
  done

  for expected_prefix in restore-drill-postgres- restore-drill-payload-; do
    collect_cleanup_resource_ids ids volume ls -q --filter "name=$expected_prefix" || return 1
    for id in "${ids[@]}"; do
      metadata="$(run_cleanup_command docker volume inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}|{{ index .Labels "com.docker.compose.project" }}' "$id")" || return 1
      IFS='|' read -r name instance run_id project <<< "$metadata"
      is_valid_instance_project_name "$instance" && is_valid_run_id "$run_id" && [ "$project" = "${instance}_restore_drill_${run_id}" ] && { [ "$name" = "restore-drill-postgres-${run_id}" ] || [ "$name" = "restore-drill-payload-${run_id}" ]; } || { printf '%s\n' 'Odmowa potwierdzenia zasobu restore drillu o oczekiwanym prefiksie' >&2; return 1; }
      [ "$instance" != "$INSTANCE_PROJECT_NAME" ] || return 1
    done
  done

  for expected_prefix in restore-drill-scratch- restore-drill-fetch-; do
    collect_cleanup_resource_ids ids network ls -q --filter "name=$expected_prefix" || return 1
    for id in "${ids[@]}"; do
      metadata="$(run_cleanup_command docker network inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}|{{ index .Labels "com.docker.compose.project" }}' "$id")" || return 1
      IFS='|' read -r name instance run_id project <<< "$metadata"
      is_valid_instance_project_name "$instance" && is_valid_run_id "$run_id" && [ "$project" = "${instance}_restore_drill_${run_id}" ] && { [ "$name" = "restore-drill-scratch-${run_id}" ] || [ "$name" = "restore-drill-fetch-${run_id}" ]; } || { printf '%s\n' 'Odmowa potwierdzenia zasobu restore drillu o oczekiwanym prefiksie' >&2; return 1; }
      [ "$instance" != "$INSTANCE_PROJECT_NAME" ] || return 1
    done
  done
}

assert_no_instance_resources() {
  local -a ids files work_dirs
  collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 1
  [ "${#ids[@]}" -eq 0 ] || return 1
  collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 1
  [ "${#ids[@]}" -eq 0 ] || return 1
  collect_cleanup_resource_ids ids network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 1
  [ "${#ids[@]}" -eq 0 ] || return 1
  assert_expected_prefix_resources_are_verified || return 1
  shopt -s nullglob
  files=("$SCRATCH_TMP_DIR"/run-*.env)
  work_dirs=("$WORK_PARENT"/run-*)
  shopt -u nullglob
  [ "${#files[@]}" -eq 0 ] && [ "${#work_dirs[@]}" -eq 0 ]
}

drill_health_set() {
  backup_health_set "$BACKUP_HEALTH_FILE" "$1" "$2"
}

elapsed_duration_ms() {
  local now duration
  now="$(date +%s%3N)"
  if [[ "$STARTED_AT_MS" =~ ^[0-9]+$ ]] && [ "$now" -ge "$STARTED_AT_MS" ]; then
    duration="$((10#$now - 10#$STARTED_AT_MS))"
    [ "$duration" -le 14400000 ] || duration=14400000
    printf '%s' "$duration"
  else
    printf '0'
  fi
}

report_restore_drill() {
  local status="$1" cleanup_result="$2" duration payload
  duration="${TERMINAL_DURATION_MS:-0}"
  payload="$(RESTORE_DRILL_STATUS="$status" RESTORE_DRILL_RUN_ID="$RUN_ID" RESTORE_DRILL_BACKUP_ID_HASH="$BACKUP_ID_HASH" RESTORE_DRILL_STAGE="$CURRENT_STAGE" RESTORE_DRILL_DURATION_MS="$duration" RESTORE_DRILL_CLEANUP_RESULT="$cleanup_result" node --input-type=module - <<'NODE'
const duration = Number(process.env.RESTORE_DRILL_DURATION_MS);
const hash = process.env.RESTORE_DRILL_BACKUP_ID_HASH || null;
process.stdout.write(JSON.stringify({
  status: process.env.RESTORE_DRILL_STATUS,
  run_id: process.env.RESTORE_DRILL_RUN_ID,
  backup_id_hash: hash,
  stage: process.env.RESTORE_DRILL_STAGE,
  duration_ms: Number.isSafeInteger(duration) && duration >= 0 && duration <= 14_400_000 ? duration : 0,
  cleanup_result: process.env.RESTORE_DRILL_CLEANUP_RESULT,
}));
NODE
)" || return 1
  # Token remains inside the already-running API container; it never crosses the host boundary.
  printf '%s' "$payload" | run_cleanup_command docker compose --env-file "$ENV_FILE" -f "${DEPLOY_DIR}/compose.yaml" exec -T admincore-api node --input-type=module -e '
let payload = "";
for await (const chunk of process.stdin) payload += chunk;
const auditTimeoutMs = 15_000;
const response = await fetch(`http://127.0.0.1:${process.env.API_PORT ?? "8787"}/api/backups/drills/report`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-restore-drill-token": process.env.RESTORE_DRILL_REPORT_TOKEN ?? "" },
  body: payload,
  signal: AbortSignal.timeout(auditTimeoutMs),
});
if (!response.ok) process.exit(1);
' >/dev/null
}

ensure_restore_drill_started() {
  local saved_backup_id_hash="$BACKUP_ID_HASH" saved_stage="$CURRENT_STAGE" saved_terminal_duration="$TERMINAL_DURATION_MS"
  BACKUP_ID_HASH=""
  CURRENT_STAGE=preflight
  TERMINAL_DURATION_MS=""
  report_restore_drill started pending
  local status=$?
  BACKUP_ID_HASH="$saved_backup_id_hash"
  CURRENT_STAGE="$saved_stage"
  TERMINAL_DURATION_MS="$saved_terminal_duration"
  return "$status"
}

report_restore_drill_exact_terminal() {
  report_restore_drill "$DESIRED_TERMINAL_STATUS" "$OUTBOX_CLEANUP_RESULT"
}

reconcile_audit_outbox() {
  local file="$1" run_id terminal_cleanup_result terminal_retry_after_started=false
  run_id="${file##*/pending-audit-}"
  run_id="${run_id%.json}"
  read_audit_outbox "$file" "$run_id" || return 1
  RUN_ID="$run_id"
  AUDIT_OUTBOX_FILE="$file"
  STARTED_AT_MS="$OUTBOX_STARTED_AT_MS"
  BACKUP_ID_HASH="$OUTBOX_BACKUP_ID_HASH"
  CURRENT_STAGE="$OUTBOX_STAGE"
  DESIRED_TERMINAL_STATUS="$OUTBOX_DESIRED_TERMINAL_STATUS"
  OUTBOX_CLEANUP_RESULT="$OUTBOX_CLEANUP_RESULT"
  TERMINAL_DURATION_MS="$OUTBOX_TERMINAL_DURATION_MS"
  if [ -n "$DESIRED_TERMINAL_STATUS" ] && [ -n "$TERMINAL_DURATION_MS" ]; then
    report_restore_drill_exact_terminal || terminal_retry_after_started=true
  else
    terminal_cleanup_result=success
    DESIRED_TERMINAL_STATUS=failed
    OUTBOX_CLEANUP_RESULT="$terminal_cleanup_result"
    TERMINAL_DURATION_MS="$(elapsed_duration_ms)"
    write_audit_outbox || return 1
    terminal_retry_after_started=true
  fi
  if [ "$terminal_retry_after_started" = true ]; then
    ensure_restore_drill_started || return 1
    report_restore_drill_exact_terminal || return 1
  fi
  assert_no_instance_resources || return 1
  remove_audit_outbox
}

assert_no_instance_orphans() {
  local orphan_status
  if has_instance_orphans; then
    :
  else
    orphan_status=$?
    [ "$orphan_status" -eq 1 ] && return 0
    return 1
  fi
  assert_verified_instance_resources
  assert_verified_env_files
  assert_verified_audit_outbox_files
  assert_verified_work_dirs
  die 'Znaleziono osierocone zasoby restore drillu. Uruchom: ./deploy/scripts/run-restore-drill.sh --recover-scratch'
}

cleanup() {
  local cleanup_code=0
  set +e
  ( remove_current_run_resources ) || cleanup_code=1
  ( assert_current_run_removed ) || cleanup_code=1
  return "$cleanup_code"
}

finish_restore_drill() {
  local workload_exit="$?" cleanup_result=success terminal_status=failed terminal_exit=0
  trap - EXIT INT TERM
  set +e

  if ! cleanup; then
    cleanup_result=failed
    CURRENT_STAGE=cleanup
  fi

  if [ "$workload_exit" -eq 0 ] && [ "$cleanup_result" = success ] && [ "$START_REPORT_SENT" = true ]; then
    CURRENT_STAGE=cleanup
    terminal_status=succeeded
  fi

  drill_health_set drill_cleanup_last_result "$cleanup_result" || terminal_exit=1
  drill_health_set drill_last_run_id "$RUN_ID" || terminal_exit=1
  drill_health_set drill_last_stage "$CURRENT_STAGE" || terminal_exit=1

  if [ "$START_REPORT_ATTEMPTED" = true ]; then
    if [ "$START_REPORT_SENT" = false ]; then
      if report_restore_drill started pending; then
        START_REPORT_SENT=true
        write_audit_outbox || terminal_exit=1
      else
        terminal_exit=1
      fi
    fi
    DESIRED_TERMINAL_STATUS="$terminal_status"
    OUTBOX_CLEANUP_RESULT="$cleanup_result"
    TERMINAL_DURATION_MS="$(elapsed_duration_ms)"
    write_audit_outbox || terminal_exit=1
    if report_restore_drill "$terminal_status" "$cleanup_result"; then
      TERMINAL_REPORT_SENT=true
      drill_health_set drill_audit_last_result success || terminal_exit=1
    else
      drill_health_set drill_audit_last_result failed || true
      terminal_exit=1
    fi
    if ! { [ "$TERMINAL_REPORT_SENT" = true ] && [ "$cleanup_result" = success ] && assert_current_run_removed && remove_audit_outbox; }; then
      terminal_exit=1
    fi
  fi

  if [ "$terminal_status" = succeeded ] && [ "$TERMINAL_REPORT_SENT" = true ] && [ "$OUTBOX_REMOVED" = true ] && [ "$terminal_exit" -eq 0 ]; then
    drill_health_set drill_success_at "$(date +%s)" || terminal_exit=1
    [ "$terminal_exit" -ne 0 ] || drill_health_set drill_last_result success || terminal_exit=1
  else
    drill_health_set drill_last_result failed || true
  fi

  if [ "$workload_exit" -ne 0 ] || [ "$cleanup_result" != success ] || [ "$terminal_exit" -ne 0 ]; then
    exit 1
  fi
}

if [ "$#" -ne 1 ] || { [ "${1:-}" != "--confirm-scratch" ] && [ "${1:-}" != "--recover-scratch" ]; }; then
  usage
  exit 2
fi

[ -f "$ENV_FILE" ] || die "Brak pliku środowiska: $ENV_FILE"
require_cmd docker
require_cmd flock
require_cmd openssl
require_cmd stat
require_cmd realpath
require_cmd df
require_cmd node
require_cmd chown
require_cmd chmod
require_cmd timeout
require_cmd sync

resolve_restore_drill_base_inputs
DEADLINE_EPOCH=$(( $(date +%s) + RESTORE_DRILL_TIMEOUT_SECONDS ))

prepare_scratch_tmp_dir
prepare_restore_drill_work_parent
prepare_audit_outbox_dir

exec {LOCK_FD}>"${SCRATCH_TMP_DIR}/restore-drill.lock"
flock -n "$LOCK_FD" || die 'Restore drill już działa dla tej instancji'

if [ "$1" = "--recover-scratch" ]; then
  if has_instance_orphans; then
    :
  else
    orphan_status=$?
    if [ "$orphan_status" -eq 1 ]; then
      assert_expected_prefix_resources_are_verified || exit 1
      exit 0
    fi
    exit 1
  fi
  remove_verified_instance_resources
  assert_no_instance_resources || die 'Nie udało się usunąć wszystkich zasobów restore drillu'
  shopt -s nullglob
  for outbox_file in "$AUDIT_OUTBOX_DIR"/pending-audit-*.json; do
    reconcile_audit_outbox "$outbox_file" || { drill_health_set drill_audit_last_result failed || true; drill_health_set drill_last_result failed || true; exit 1; }
  done
  shopt -u nullglob
  exit 0
fi

assert_no_instance_orphans
RESTORE_DRILL_ENABLED="$(resolve_config_value "RESTORE_DRILL_ENABLED" "false")"
RESTORE_DRILL_ONCE="$(resolve_config_value "RESTORE_DRILL_ONCE" "false")"
[ "$RESTORE_DRILL_ENABLED" = "true" ] || die 'RESTORE_DRILL_ENABLED must equal true'
[ "$RESTORE_DRILL_ONCE" = "true" ] || die 'RESTORE_DRILL_ONCE must equal true'
resolve_restore_drill_compose_inputs
assert_restore_drill_memory_capacity
RESTORE_DRILL_API_IMAGE_ID="$(resolve_local_image_id "$ADMINCORE_API_IMAGE")"
RESTORE_DRILL_POSTGRES_IMAGE_ID="$(resolve_local_image_id "$RESTORE_DRILL_POSTGRES_SOURCE_IMAGE")"
assert_admincore_archive_crypto_cli "$RESTORE_DRILL_API_IMAGE_ID"
assert_restore_drill_disk_space

RUN_ID="$(openssl rand -hex 16)"
RUN_PROJECT="${INSTANCE_PROJECT_NAME}_restore_drill_${RUN_ID}"
trap finish_restore_drill EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# prepare_restore_drill_work_dir is intentionally reached only after the finalizer.
prepare_run_work_dir
umask 077
RUN_ENV_FILE="${SCRATCH_TMP_DIR}/run-${RUN_ID}.env"
(set -o noclobber; : > "$RUN_ENV_FILE") || die 'Nie można utworzyć pliku środowiska restore drillu'
chmod 600 "$RUN_ENV_FILE"
SCRATCH_PASSWORD="$(openssl rand -hex 32)"
SCRATCH_JWT_SECRET="$(openssl rand -hex 32)"
SCRATCH_JWT_SHA256="$(printf %s "$SCRATCH_JWT_SECRET" | openssl dgst -sha256 -hex | cut -d ' ' -f2)"
[[ "$SCRATCH_JWT_SHA256" =~ ^[a-f0-9]{64}$ ]] || die 'Nie udało się wyliczyć hasha scratch JWT'
printf '%s\n' \
  "RESTORE_DRILL_RUN_ID=$RUN_ID" \
  "RESTORE_DRILL_INSTANCE_PROJECT=$INSTANCE_PROJECT_NAME" \
  "RESTORE_DRILL_SCRATCH_PASSWORD=$SCRATCH_PASSWORD" \
  "RESTORE_DRILL_SCRATCH_JWT_SECRET=$SCRATCH_JWT_SECRET" \
  "RESTORE_DRILL_SCRATCH_JWT_SHA256=$SCRATCH_JWT_SHA256" \
  "RESTORE_DRILL_WORK_DIR=$WORK_DIR" \
  "RESTORE_DRILL_WORKER_UID=$RESTORE_DRILL_WORKER_UID" \
  "RESTORE_DRILL_WORKER_GID=$RESTORE_DRILL_WORKER_GID" \
  "POSTGRES_PORT=$POSTGRES_PORT" \
  "JWT_EXPIRY=$JWT_EXPIRY" \
  "RESTORE_DRILL_API_IMAGE_ID=$RESTORE_DRILL_API_IMAGE_ID" \
  "RESTORE_DRILL_POSTGRES_IMAGE_ID=$RESTORE_DRILL_POSTGRES_IMAGE_ID" \
  "RESTORE_DRILL_MAX_ARCHIVE_BYTES=$RESTORE_DRILL_MAX_ARCHIVE_BYTES" \
  "RESTORE_DRILL_MAX_DECOMPRESSED_BYTES=$RESTORE_DRILL_MAX_DECOMPRESSED_BYTES" \
  "RESTORE_DRILL_MAX_ARCHIVE_FILES=$RESTORE_DRILL_MAX_ARCHIVE_FILES" \
  "RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS=$RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS" \
  "RESTORE_DRILL_WORK_RESERVE_BYTES=$RESTORE_DRILL_WORK_RESERVE_BYTES" \
  "RESTORE_DRILL_PAYLOAD_TMPFS_BYTES=$RESTORE_DRILL_PAYLOAD_TMPFS_BYTES" \
  "RESTORE_DRILL_POSTGRES_TMPFS_BYTES=$RESTORE_DRILL_POSTGRES_TMPFS_BYTES" \
  "BACKUP_ENCRYPTION_KEY=$BACKUP_ENCRYPTION_KEY" \
  "BACKUP_SIGNING_KEY=$BACKUP_SIGNING_KEY" \
  "S3_BACKUP_ENDPOINT=$S3_BACKUP_ENDPOINT" \
  "S3_BACKUP_BUCKET=$S3_BACKUP_BUCKET" \
  "S3_BACKUP_REGION=$S3_BACKUP_REGION" \
  "S3_BACKUP_ACCESS_KEY=$S3_BACKUP_ACCESS_KEY" \
  "S3_BACKUP_SECRET_KEY=$S3_BACKUP_SECRET_KEY" > "$RUN_ENV_FILE"
# Resolve and validate the isolated topology before any container is created.
export RESTORE_DRILL_DEPLOY_DIR="$DEPLOY_DIR"
export RESTORE_DRILL_EXPECTED_RUN_ID="$RUN_ID"
export RESTORE_DRILL_EXPECTED_INSTANCE="$INSTANCE_PROJECT_NAME"
export RESTORE_DRILL_EXPECTED_PROJECT="$RUN_PROJECT"
export RESTORE_DRILL_EXPECTED_WORK_DIR="$WORK_DIR"
export RESTORE_DRILL_EXPECTED_PASSWORD="$SCRATCH_PASSWORD"
export RESTORE_DRILL_EXPECTED_JWT_SECRET="$SCRATCH_JWT_SECRET"
export RESTORE_DRILL_EXPECTED_JWT_SHA256="$SCRATCH_JWT_SHA256"
export RESTORE_DRILL_EXPECTED_API_IMAGE="$RESTORE_DRILL_API_IMAGE_ID"
export RESTORE_DRILL_EXPECTED_POSTGRES_IMAGE="$RESTORE_DRILL_POSTGRES_IMAGE_ID"
export RESTORE_DRILL_EXPECTED_POSTGRES_PORT="$POSTGRES_PORT"
export RESTORE_DRILL_EXPECTED_JWT_EXPIRY="$JWT_EXPIRY"
export RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_BYTES="$RESTORE_DRILL_MAX_ARCHIVE_BYTES"
export RESTORE_DRILL_EXPECTED_MAX_DECOMPRESSED_BYTES="$RESTORE_DRILL_MAX_DECOMPRESSED_BYTES"
export RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_FILES="$RESTORE_DRILL_MAX_ARCHIVE_FILES"
export RESTORE_DRILL_EXPECTED_MAX_BACKUP_AGE_SECONDS="$RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS"
export RESTORE_DRILL_EXPECTED_PAYLOAD_TMPFS_BYTES="$RESTORE_DRILL_PAYLOAD_TMPFS_BYTES"
export RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES="$RESTORE_DRILL_POSTGRES_TMPFS_BYTES"
export RESTORE_DRILL_EXPECTED_WORKER_UID="$RESTORE_DRILL_WORKER_UID"
export RESTORE_DRILL_EXPECTED_WORKER_GID="$RESTORE_DRILL_WORKER_GID"
assert_resolved_compose_config
run_restore_drill_compose create --no-build --no-deps restore-drill-fetcher restore-drill-runner
remove_api_preflight_containers
unset RESTORE_DRILL_DEPLOY_DIR RESTORE_DRILL_EXPECTED_RUN_ID RESTORE_DRILL_EXPECTED_INSTANCE RESTORE_DRILL_EXPECTED_PROJECT RESTORE_DRILL_EXPECTED_WORK_DIR RESTORE_DRILL_EXPECTED_PASSWORD RESTORE_DRILL_EXPECTED_JWT_SECRET RESTORE_DRILL_EXPECTED_JWT_SHA256 RESTORE_DRILL_EXPECTED_API_IMAGE RESTORE_DRILL_EXPECTED_POSTGRES_IMAGE RESTORE_DRILL_EXPECTED_POSTGRES_PORT RESTORE_DRILL_EXPECTED_JWT_EXPIRY RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_BYTES RESTORE_DRILL_EXPECTED_MAX_DECOMPRESSED_BYTES RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_FILES RESTORE_DRILL_EXPECTED_MAX_BACKUP_AGE_SECONDS RESTORE_DRILL_EXPECTED_PAYLOAD_TMPFS_BYTES RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES RESTORE_DRILL_EXPECTED_WORKER_UID RESTORE_DRILL_EXPECTED_WORKER_GID SCRATCH_PASSWORD SCRATCH_JWT_SECRET SCRATCH_JWT_SHA256
CURRENT_STAGE=preflight
STARTED_AT_MS="$(date +%s%3N)"
AUDIT_OUTBOX_FILE="${AUDIT_OUTBOX_DIR}/pending-audit-${RUN_ID}.json"
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu'
drill_health_set drill_last_attempt_at "$(date +%s)"
drill_health_set drill_last_run_id "$RUN_ID"
drill_health_set drill_last_stage "$CURRENT_STAGE"
START_REPORT_ATTEMPTED=true
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu'
report_restore_drill started pending
START_REPORT_SENT=true
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu'
run_restore_drill_compose up -d --wait --wait-timeout 120 restore-drill-db
assert_scratch_db_container
# This constrained runner path checks the PostgreSQL marker before the fetcher gains access to S3.
run_restore_drill_compose run --rm --no-deps restore-drill-runner --check-db
CURRENT_STAGE=fetch
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu'
run_restore_drill_compose run --rm --no-deps restore-drill-fetcher
BACKUP_ID_HASH="$(run_restore_drill_compose run --rm --no-deps restore-drill-runner --backup-id-hash)"
[[ "$BACKUP_ID_HASH" =~ ^[a-f0-9]{64}$ ]] || die 'Nieprawidłowy hash backupu restore drillu'
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu'
CURRENT_STAGE=restore
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu'
run_restore_drill_compose run --rm --no-deps restore-drill-runner
