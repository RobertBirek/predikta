#!/bin/bash -p

restore_drill_trust_root_invalid() {
  printf '%s\n' 'restore_drill_trust_root_invalid' >&2
  exit 1
}

restore_drill_sanitized_launcher_environment() {
  local name value
  for name in $(compgen -e); do
    value="${!name}"
    case "$name" in
      PATH) [ "$value" = '/usr/sbin:/usr/bin:/sbin:/bin' ] || return 1 ;;
      HOME) [ "$value" = '/nonexistent' ] || return 1 ;;
      LC_ALL|LANG) [ "$value" = C ] || return 1 ;;
      TZ) [ "$value" = UTC ] || return 1 ;;
      COMPOSE_PROJECT_NAME|RESTORE_DRILL_ENABLED|RESTORE_DRILL_ONCE) ;;
      PWD) [[ "$value" = /* ]] || return 1 ;;
      SHLVL) [[ "$value" =~ ^[0-9]+$ ]] || return 1 ;;
      _) [ "$value" = /usr/bin/env ] || return 1 ;;
      *) return 1 ;;
    esac
  done
}

if ! restore_drill_sanitized_launcher_environment; then
  declare -a restore_drill_launcher_environment
  local_restore_drill_launcher_key=''
  restore_drill_launcher_environment=(
    -i
    PATH=/usr/sbin:/usr/bin:/sbin:/bin
    HOME=/nonexistent
    LC_ALL=C
    LANG=C
    TZ=UTC
  )
  for local_restore_drill_launcher_key in COMPOSE_PROJECT_NAME RESTORE_DRILL_ENABLED RESTORE_DRILL_ONCE; do
    [ -v "$local_restore_drill_launcher_key" ] || continue
    restore_drill_launcher_environment+=("${local_restore_drill_launcher_key}=${!local_restore_drill_launcher_key}")
  done
  exec /usr/bin/env "${restore_drill_launcher_environment[@]}" /bin/bash -p "$0" "$@"
  restore_drill_trust_root_invalid
fi

set -euo pipefail
IFS=$' \t\n'

readonly RESTORE_DRILL_SYSTEM_PATH='/usr/sbin:/usr/bin:/sbin:/bin'

restore_drill_resolve_system_tool() {
  local tool_path
  tool_path="$(PATH="$RESTORE_DRILL_SYSTEM_PATH" command -v -- "$1" 2>/dev/null)" || return 1
  case "$tool_path" in
    /usr/sbin/*|/usr/bin/*|/sbin/*|/bin/*) printf '%s' "$tool_path" ;;
    *) return 1 ;;
  esac
}

RESTORE_DRILL_READLINK_BIN="$(restore_drill_resolve_system_tool readlink)" || restore_drill_trust_root_invalid
RESTORE_DRILL_STAT_BIN="$(restore_drill_resolve_system_tool stat)" || restore_drill_trust_root_invalid
RESTORE_DRILL_SHA256SUM_BIN="$(restore_drill_resolve_system_tool sha256sum)" || restore_drill_trust_root_invalid
readonly RESTORE_DRILL_READLINK_BIN RESTORE_DRILL_STAT_BIN RESTORE_DRILL_SHA256SUM_BIN

restore_drill_system_readlink() {
  "$RESTORE_DRILL_READLINK_BIN" -f -- "$1" 2>/dev/null
}

restore_drill_system_stat() {
  LC_ALL=C "$RESTORE_DRILL_STAT_BIN" -Lc '%d:%i:%h:%u:%a:%s:%F' -- "$1" 2>/dev/null
}

restore_drill_trust_root_metadata() {
  local path="$1" canonical metadata device inode nlink uid mode size type
  [ ! -L "$path" ] || return 1
  canonical="$(restore_drill_system_readlink "$path")" || return 1
  [ "$canonical" = "$path" ] || return 1
  metadata="$(restore_drill_system_stat "$path")" || return 1
  IFS=: read -r device inode nlink uid mode size type <<< "$metadata" || return 1
  [[ "$device" =~ ^[0-9]+$ && "$inode" =~ ^[0-9]+$ && "$nlink" =~ ^[0-9]+$ && "$uid" =~ ^[0-9]+$ && "$mode" =~ ^[0-7]+$ && "$size" =~ ^[0-9]+$ ]] || return 1
  [ "$type" = 'regular file' ] || return 1
  [ "$nlink" = 1 ] || return 1
  [ "$uid" = 0 ] || return 1
  (( (8#$mode & 8#22) == 0 && size <= 1048576 )) || return 1
  printf '%s' "$metadata"
}

restore_drill_trust_root_directory() {
  local path="$1" canonical metadata device inode nlink uid mode size type
  [ ! -L "$path" ] || return 1
  canonical="$(restore_drill_system_readlink "$path")" || return 1
  [ "$canonical" = "$path" ] || return 1
  metadata="$(restore_drill_system_stat "$path")" || return 1
  IFS=: read -r device inode nlink uid mode size type <<< "$metadata" || return 1
  [[ "$device" =~ ^[0-9]+$ && "$inode" =~ ^[0-9]+$ && "$uid" =~ ^[0-9]+$ && "$mode" =~ ^[0-7]+$ && "$size" =~ ^[0-9]+$ ]] || return 1
  [ "$type" = directory ] || return 1
  [ "$uid" = 0 ] || return 1
  (( (8#$mode & 8#22) == 0 )) || return 1
}

restore_drill_trust_root_ancestors() {
  local parent="$1" current='/' component
  local -a components
  restore_drill_trust_root_directory / || return 1
  IFS=/ read -r -a components <<< "${parent#/}"
  for component in "${components[@]}"; do
    [ -n "$component" ] || continue
    current="${current%/}/${component}"
    restore_drill_trust_root_directory "$current" || return 1
  done
}

restore_drill_verify_trust_root_file() {
  local path="$1" expected_hash="$2" parent before after digest canonical
  parent="${path%/*}"
  restore_drill_trust_root_ancestors "$parent" || return 1
  before="$(restore_drill_trust_root_metadata "$path")" || return 1
  digest="$("$RESTORE_DRILL_SHA256SUM_BIN" -- "$path" 2>/dev/null)" || return 1
  digest="${digest%%[[:space:]]*}"
  [[ "$digest" =~ ^[a-f0-9]{64}$ && "$digest" = "$expected_hash" ]] || return 1
  after="$(restore_drill_trust_root_metadata "$path")" || return 1
  [ "$before" = "$after" ] || return 1
  canonical="$(restore_drill_system_readlink "$path")" || return 1
  [ "$canonical" = "$path" ]
}

RESTORE_DRILL_SCRIPT_PATH="$(restore_drill_system_readlink "$0")" || restore_drill_trust_root_invalid
case "$RESTORE_DRILL_SCRIPT_PATH" in
  /*/run-restore-drill.sh) ;;
  *) restore_drill_trust_root_invalid ;;
esac
readonly SCRIPT_DIR="${RESTORE_DRILL_SCRIPT_PATH%/*}"
readonly DEPLOY_DIR="${SCRIPT_DIR%/*}"
readonly PROJECT_ROOT="${DEPLOY_DIR%/*}"
readonly RESTORE_DRILL_TRUSTED_BACKUP_HEALTH_PATH="${SCRIPT_DIR}/lib/backup-health.sh"
readonly RESTORE_DRILL_TRUSTED_BUNDLE_VERIFIER_PATH="${SCRIPT_DIR}/lib/restore-drill-bundle-verify.mjs"
readonly RESTORE_DRILL_TRUSTED_BACKUP_HEALTH_SHA256='229cee564ee8469f300f724742198e71dec95a17f6394bae77b87434c332be4a'
readonly RESTORE_DRILL_TRUSTED_BUNDLE_VERIFIER_SHA256='a842f859b135b9246aa678b5fdd2578fe4f136d0707ee818b71032bef31d8beb'

restore_drill_verify_trust_root_file "$RESTORE_DRILL_TRUSTED_BACKUP_HEALTH_PATH" "$RESTORE_DRILL_TRUSTED_BACKUP_HEALTH_SHA256" ||
  restore_drill_trust_root_invalid
restore_drill_verify_trust_root_file "$RESTORE_DRILL_TRUSTED_BUNDLE_VERIFIER_PATH" "$RESTORE_DRILL_TRUSTED_BUNDLE_VERIFIER_SHA256" ||
  restore_drill_trust_root_invalid

RESTORE_DRILL_NODE_BIN="$(restore_drill_resolve_system_tool node)" || restore_drill_trust_root_invalid
readonly RESTORE_DRILL_NODE_BIN

node() {
  "$RESTORE_DRILL_NODE_BIN" "$@"
}

readonly RESTORE_DRILL_VERIFIER_PATH="${SCRIPT_DIR}/lib/restore-drill-verify.sql"
readonly RESTORE_DRILL_TECHNICAL_ACL_PATH="${RESTORE_DRILL_VERIFIER_PATH%/*}/restore-drill-technical-acl.sql"
readonly RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_PATH="${RESTORE_DRILL_VERIFIER_PATH%/*}/restore-drill-technical-acl-verify.sql"
readonly RESTORE_DRILL_TRUSTED_SQL_MAX_BYTES=1048576
readonly RESTORE_DRILL_TRUSTED_SQL_OWNER_UID=0
readonly RESTORE_DRILL_TRUSTED_SQL_OWNER_GID=0
readonly RESTORE_DRILL_TRUSTED_SQL_MODE=644
source "$RESTORE_DRILL_TRUSTED_BACKUP_HEALTH_PATH"
ENV_FILE="${DEPLOY_DIR}/.env"
RUN_ENV_FILE=""
STATIC_COMPOSE_ENV_FILE=""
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
RESTORE_DRILL_STATE_ROOT=""
RESTORE_DIAGNOSTIC_FILE=""
LEGACY_AUDIT_OUTBOX_DIR=""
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
ARCHIVE_CRYPTO_PROBE_VOLUME=""
ARCHIVE_CRYPTO_PROBE_ID=""
ARCHIVE_CRYPTO_PROBE_CLEANUP_REQUIRED=false
ARCHIVE_CRYPTO_PROBE_CREATE_CONFIRMED=false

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
  INSTANCE_PROJECT_NAME="$(resolve_config_value "COMPOSE_PROJECT_NAME" "admincore")"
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
  RESTORE_DRILL_STATE_ROOT="${DATA_ROOT}/restore-drill-state"
  AUDIT_OUTBOX_DIR="${RESTORE_DRILL_STATE_ROOT}/${INSTANCE_PROJECT_NAME}"
  RESTORE_DIAGNOSTIC_FILE="${AUDIT_OUTBOX_DIR}/restore-diagnostic"
  LEGACY_AUDIT_OUTBOX_DIR="${DATA_ROOT}/backup-health/restore-drill-outbox/${INSTANCE_PROJECT_NAME}"
}

prepare_restore_drill_state_dirs() {
  local state_result
  local -a verified_state
  state_result="$(DATA_ROOT="$DATA_ROOT" INSTANCE_PROJECT_NAME="$INSTANCE_PROJECT_NAME" node --input-type=module <<'NODE'
import { closeSync, constants, fsyncSync, fstatSync, mkdirSync, openSync, readdirSync } from "node:fs";
import { normalize } from "node:path";

const dataRoot = process.env.DATA_ROOT ?? "";
const instance = process.env.INSTANCE_PROJECT_NAME ?? "";
const flags = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;
const uid = process.getuid();
const descriptors = [];

const fail = () => { throw new Error("unsafe restore-drill state path"); };
const openChild = (parent, component) => openSync(`/proc/self/fd/${parent}/${component}`, flags);
const statDirectory = (descriptor) => {
  const stat = fstatSync(descriptor);
  if (!stat.isDirectory()) fail();
  return stat;
};
const validateAncestor = (stat, dataRootDirectory) => {
  if (stat.uid !== 0 && stat.uid !== uid) fail();
  const writable = (stat.mode & 0o022) !== 0;
  if (dataRootDirectory) {
    if (stat.uid !== uid || (stat.mode & 0o700) !== 0o700 || writable) fail();
  } else if (writable && !(stat.uid === 0 && (stat.mode & 0o1000) !== 0)) {
    fail();
  }
};
const openOrCreatePrivateChild = (parent, component) => {
  let descriptor;
  let created = false;
  try {
    descriptor = openChild(parent, component);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    mkdirSync(`/proc/self/fd/${parent}/${component}`, { mode: 0o700 });
    descriptor = openChild(parent, component);
    created = true;
  }
  const stat = statDirectory(descriptor);
  if (stat.uid !== uid || (stat.mode & 0o777) !== 0o700) fail();
  descriptors.push(descriptor);
  if (created) fsyncSync(parent);
  return descriptor;
};

try {
  if (!dataRoot.startsWith("/") || !/^[a-z0-9][a-z0-9_-]*$/.test(instance)) fail();
  const components = normalize(dataRoot).split("/").filter(Boolean);
  let parent = openSync("/", flags);
  descriptors.push(parent);
  validateAncestor(statDirectory(parent), components.length === 0);
  for (let index = 0; index < components.length; index += 1) {
    const child = openChild(parent, components[index]);
    descriptors.push(child);
    validateAncestor(statDirectory(child), index === components.length - 1);
    parent = child;
  }
  const dataDescriptor = parent;

  // Legacy is inspected before any state mutation through retained directory FDs only.
  const legacyComponents = ["backup-health", "restore-drill-outbox", instance];
  let legacyDescriptor = dataDescriptor;
  let legacyMissing = false;
  for (const component of legacyComponents) {
    if (legacyMissing) break;
    try {
      const child = openChild(legacyDescriptor, component);
      descriptors.push(child);
      legacyDescriptor = child;
      statDirectory(child);
    } catch (error) {
      if (error?.code === "ENOENT") {
        legacyMissing = true;
      } else {
        throw error;
      }
    }
  }
  if (!legacyMissing && readdirSync(`/proc/self/fd/${legacyDescriptor}`).length !== 0) fail();

  const stateRoot = openOrCreatePrivateChild(dataDescriptor, "restore-drill-state");
  const outbox = openOrCreatePrivateChild(stateRoot, instance);
  const stateRootStat = statDirectory(stateRoot);
  const outboxStat = statDirectory(outbox);
  process.stdout.write(`${stateRootStat.dev}:${stateRootStat.ino}\n${outboxStat.dev}:${outboxStat.ino}\n`);
} catch {
  process.exitCode = 1;
} finally {
  for (const descriptor of descriptors.reverse()) {
    try { closeSync(descriptor); } catch {}
  }
}
NODE
  )" || die 'DATA_ROOT, prywatny stan lub historyczny outbox restore drillu jest niebezpieczny'
  mapfile -t verified_state <<< "$state_result"
  [ "${#verified_state[@]}" -eq 2 ] || die 'Nie można potwierdzić prywatnego stanu restore drillu'
  RESTORE_DRILL_STATE_ROOT_DEVICE="${verified_state[0]%%:*}"
  RESTORE_DRILL_STATE_ROOT_INODE="${verified_state[0]#*:}"
  RESTORE_DIAGNOSTIC_PARENT_DEVICE="${verified_state[1]%%:*}"
  RESTORE_DIAGNOSTIC_PARENT_INODE="${verified_state[1]#*:}"
}

assert_private_audit_outbox_dir() {
  RESTORE_DIAGNOSTIC_PARENT_DEVICE="$RESTORE_DIAGNOSTIC_PARENT_DEVICE" RESTORE_DIAGNOSTIC_PARENT_INODE="$RESTORE_DIAGNOSTIC_PARENT_INODE" AUDIT_OUTBOX_DIR="$AUDIT_OUTBOX_DIR" node --input-type=module <<'NODE'
import { constants, fstatSync, lstatSync, openSync, closeSync } from "node:fs";
let descriptor = -1;
try {
  descriptor = openSync(process.env.AUDIT_OUTBOX_DIR, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  const stat = fstatSync(descriptor);
  const path = lstatSync(process.env.AUDIT_OUTBOX_DIR);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o700 || path.isSymbolicLink() || stat.dev !== path.dev || stat.ino !== path.ino || `${stat.dev}` !== process.env.RESTORE_DIAGNOSTIC_PARENT_DEVICE || `${stat.ino}` !== process.env.RESTORE_DIAGNOSTIC_PARENT_INODE) process.exit(1);
} catch {
  process.exitCode = 1;
} finally {
  if (descriptor !== -1) closeSync(descriptor);
}
NODE
}

assert_legacy_audit_outbox_is_empty() {
  : # The descriptor-anchored legacy check runs before private-state creation above.
}

resolve_restore_drill_static_inputs() {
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
}

resolve_restore_drill_startup_inputs() {
  BACKUP_ENCRYPTION_KEY="$(require_trusted_config_value "BACKUP_ENCRYPTION_KEY")"
  BACKUP_SIGNING_KEY="$(require_trusted_config_value "BACKUP_SIGNING_KEY")"
  S3_BACKUP_ENDPOINT="$(require_trusted_config_value "S3_BACKUP_ENDPOINT")"
  S3_BACKUP_BUCKET="$(require_trusted_config_value "S3_BACKUP_BUCKET")"
  S3_BACKUP_REGION="$(resolve_trusted_config_value "S3_BACKUP_REGION" "us-east-1")"
  S3_BACKUP_ACCESS_KEY="$(require_trusted_config_value "S3_BACKUP_ACCESS_KEY")"
  S3_BACKUP_SECRET_KEY="$(require_trusted_config_value "S3_BACKUP_SECRET_KEY")"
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

cleanup_archive_crypto_probe_volume() {
  local cleanup_deadline metadata now
  local -a volume_names
  [ "$ARCHIVE_CRYPTO_PROBE_CLEANUP_REQUIRED" = true ] || return 0
  cleanup_deadline=$(( $(date +%s) + RESTORE_DRILL_CLEANUP_TIMEOUT_SECONDS ))
  while :; do
    collect_cleanup_resource_ids volume_names volume ls -q --filter "name=$ARCHIVE_CRYPTO_PROBE_VOLUME" || {
      printf '%s\n' 'Nie można odczytać tymczasowego wolumenu probe restore drillu przed cleanupem' >&2
      return 1
    }
    if [ "${#volume_names[@]}" -eq 0 ]; then
      if [ "$ARCHIVE_CRYPTO_PROBE_CREATE_CONFIRMED" = true ]; then
        ARCHIVE_CRYPTO_PROBE_CLEANUP_REQUIRED=false
        return 0
      fi
      now="$(date +%s)"
      [ "$now" -lt "$cleanup_deadline" ] || {
        ARCHIVE_CRYPTO_PROBE_CLEANUP_REQUIRED=false
        return 0
      }
      run_cleanup_command sleep 1 || {
        printf '%s\n' 'Nie można potwierdzić quiescence tymczasowego wolumenu probe restore drillu' >&2
        return 1
      }
      continue
    fi
    [ "${#volume_names[@]}" -eq 1 ] && [ "${volume_names[0]}" = "$ARCHIVE_CRYPTO_PROBE_VOLUME" ] || {
      printf '%s\n' 'Odmowa usunięcia niezweryfikowanego tymczasowego wolumenu probe restore drillu' >&2
      return 1
    }
    metadata="$(run_cleanup_command docker volume inspect --format '{{.Name}}|{{ index .Labels "com.predikta.restore-drill.probe" }}|{{ index .Labels "com.predikta.restore-drill.instance" }}' "$ARCHIVE_CRYPTO_PROBE_VOLUME")" || {
      printf '%s\n' 'Nie można zweryfikować tymczasowego wolumenu probe restore drillu przed cleanupem' >&2
      return 1
    }
    [ "$metadata" = "${ARCHIVE_CRYPTO_PROBE_VOLUME}|${ARCHIVE_CRYPTO_PROBE_ID}|${INSTANCE_PROJECT_NAME}" ] || {
      printf '%s\n' 'Odmowa usunięcia niezweryfikowanego tymczasowego wolumenu probe restore drillu' >&2
      return 1
    }
    run_cleanup_command docker volume rm -f "$ARCHIVE_CRYPTO_PROBE_VOLUME" >/dev/null || {
      printf '%s\n' 'Nie udało się usunąć tymczasowego wolumenu probe restore drillu' >&2
      return 1
    }
    ARCHIVE_CRYPTO_PROBE_CLEANUP_REQUIRED=false
    return 0
  done
}

assert_admincore_archive_crypto_cli() {
  local image="$1"
  ARCHIVE_CRYPTO_PROBE_ID="$(openssl rand -hex 16)" || die 'Nie można utworzyć identyfikatora wolumenu probe restore drillu'
  ARCHIVE_CRYPTO_PROBE_VOLUME="predikta-restore-drill-probe-${ARCHIVE_CRYPTO_PROBE_ID}"
  ARCHIVE_CRYPTO_PROBE_CLEANUP_REQUIRED=true
  ARCHIVE_CRYPTO_PROBE_CREATE_CONFIRMED=false

  run_with_deadline docker volume create --driver local \
    --label "com.predikta.restore-drill.probe=$ARCHIVE_CRYPTO_PROBE_ID" \
    --label "com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" \
    --opt type=tmpfs --opt device=tmpfs --opt o=size=16m,mode=0700,noswap \
    "$ARCHIVE_CRYPTO_PROBE_VOLUME" >/dev/null ||
    die 'Host lub Docker nie obsługuje lokalnego wolumenu tmpfs z noswap wymaganego przez restore drill.'
  ARCHIVE_CRYPTO_PROBE_CREATE_CONFIRMED=true
  # Capability probe, not a runtime worker: keep this intentionally tighter than Compose services.
  run_with_deadline docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges:true --read-only --user node:node \
    --mount type=volume,src=$ARCHIVE_CRYPTO_PROBE_VOLUME,dst=/tmp --pids-limit 32 --memory 64m --cpus 0.25 --entrypoint /bin/sh \
    "$image" -ceu ':' >/dev/null 2>&1 ||
    die 'Host lub Docker nie obsługuje lokalnego wolumenu tmpfs z noswap wymaganego przez restore drill.'
  run_with_deadline docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges:true --read-only --user node:node \
    --mount type=volume,src=$ARCHIVE_CRYPTO_PROBE_VOLUME,dst=/tmp --pids-limit 32 --memory 64m --cpus 0.25 --entrypoint /bin/sh \
    "$image" -ceu 'test -r /app/backup-archive-crypto.js' >/dev/null 2>&1 ||
    die "Obraz admincore-api: $image nie zawiera wymaganego /app/backup-archive-crypto.js. Uruchom: docker compose --env-file deploy/.env -f deploy/compose.yaml build admincore-api; potem uruchom restore drill ponownie."
  cleanup_archive_crypto_probe_volume || die 'Nie udało się bezpiecznie usunąć tymczasowego wolumenu probe restore drillu'
}

resolve_local_image_id() {
  local source_image="$1" image_id
  image_id="$(run_with_deadline docker image inspect --format '{{.Id}}' "$source_image")" || {
    case "$?" in
      124|137) die "Przekroczono deadline podczas inspekcji obrazu $source_image" ;;
    esac
    die "Brak lokalnego obrazu: $source_image. Zbuduj lub pobierz właściwy obraz przed uruchomieniem restore drillu."
  }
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
  [ -f "$temporary" ] && [ ! -L "$temporary" ] && [ "$(stat -c '%u' "$temporary")" = "$(id -u)" ] && [ "$(stat -c '%h' "$temporary")" = 1 ] && [ "$(stat -c '%a' "$temporary")" = 600 ] || { rm -f -- "$temporary"; return 1; }
  sync -f "$temporary" && mv -f -- "$temporary" "$AUDIT_OUTBOX_FILE" && sync -f "$AUDIT_OUTBOX_FILE" && fsync_audit_outbox_dir "$AUDIT_OUTBOX_DIR"
}

assert_audit_outbox_file() {
  local file="$1" run_id="$2"
  assert_private_audit_outbox_dir && [ "$file" = "${AUDIT_OUTBOX_DIR}/pending-audit-${run_id}.json" ] && [ -f "$file" ] && [ ! -L "$file" ] && [ "$(stat -c '%u' "$file")" = "$(id -u)" ] && [ "$(stat -c '%h' "$file")" = 1 ] && [ "$(stat -c '%a' "$file")" = 600 ]
}

read_audit_outbox() {
  local file="$1" run_id="$2" output
  assert_audit_outbox_file "$file" "$run_id" || return 1
  output="$(INSTANCE_PROJECT_NAME="$INSTANCE_PROJECT_NAME" EXPECTED_RUN_ID="$run_id" node --input-type=module - "$file" <<'NODE'
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from "node:fs";
const file = process.argv[2];
let descriptor = -1;
try {
  descriptor = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  const before = fstatSync(descriptor);
  if (!before.isFile() || before.uid !== process.getuid() || before.nlink !== 1 || (before.mode & 0o777) !== 0o600 || before.size > 8192) process.exit(1);
  const buffer = Buffer.alloc(before.size);
  let offset = 0;
  while (offset < buffer.length) {
    try {
      const count = readSync(descriptor, buffer, offset, buffer.length - offset, offset);
      if (count <= 0) process.exit(1);
      offset += count;
    } catch (error) {
      if (error?.code !== "EINTR") throw error;
    }
  }
  const after = fstatSync(descriptor);
  const path = lstatSync(file);
  if (after.dev !== before.dev || after.ino !== before.ino || after.size !== before.size || path.isSymbolicLink() || path.dev !== before.dev || path.ino !== before.ino) process.exit(1);
  const value = JSON.parse(buffer.toString("utf8"));
const keys = ["version", "instance", "run_id", "started_at_ms", "start_attempted", "start_confirmed", "backup_id_hash", "stage", "desired_terminal_status", "cleanup_result", "terminal_duration_ms"];
  if (Object.keys(value).length !== keys.length || !keys.every((key) => Object.hasOwn(value, key)) || value.version !== 1 || value.instance !== process.env.INSTANCE_PROJECT_NAME || value.run_id !== process.env.EXPECTED_RUN_ID || !Number.isSafeInteger(value.started_at_ms) || value.started_at_ms < 0 || typeof value.start_attempted !== "boolean" || typeof value.start_confirmed !== "boolean" || !(value.backup_id_hash === null || /^[a-f0-9]{64}$/.test(value.backup_id_hash)) || !["preflight", "fetch", "restore", "verify", "cleanup"].includes(value.stage) || !(value.desired_terminal_status === null || ["succeeded", "failed"].includes(value.desired_terminal_status)) || !["pending", "success", "failed"].includes(value.cleanup_result) || !(value.terminal_duration_ms === null || (Number.isSafeInteger(value.terminal_duration_ms) && value.terminal_duration_ms >= 0 && value.terminal_duration_ms <= 14_400_000))) process.exit(1);
process.stdout.write([value.started_at_ms, value.start_attempted, value.start_confirmed, value.backup_id_hash ?? "", value.stage, value.desired_terminal_status ?? "", value.cleanup_result, value.terminal_duration_ms === null ? "null" : String(value.terminal_duration_ms)].join("\n"));
} finally {
  if (descriptor !== -1) closeSync(descriptor);
}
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

is_verified_probe_volume() {
  local probe_id
  [[ "$1" =~ ^predikta-restore-drill-probe-([a-f0-9]{32})$ ]] || return 1
  probe_id="${BASH_REMATCH[1]}"
  [ "$2" = "$INSTANCE_PROJECT_NAME" ] && [ -z "$3" ] && [ -z "$4" ] && [ "$5" = "$probe_id" ]
}

is_expected_current_network() {
  [ "$1" = "restore-drill-scratch-${RUN_ID}" ] || [ "$1" = "restore-drill-fetch-${RUN_ID}" ]
}

assert_verified_instance_resources() {
  local id run_id labels probe_id
  local -a ids
  collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 1
  for id in "${ids[@]}"; do
    labels="$(run_cleanup_command docker inspect --format '{{ index .Config.Labels "com.predikta.restore-drill.instance" }}|{{ index .Config.Labels "com.predikta.restore-drill.run" }}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}' "$id")" || return 1
    IFS='|' read -r instance run_id project service <<< "$labels"
    is_valid_run_id "$run_id" && [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$project" = "${INSTANCE_PROJECT_NAME}_restore_drill_${run_id}" ] && { [ "$service" = restore-drill-db ] || [ "$service" = restore-drill-fetcher ] || [ "$service" = restore-drill-runner ]; } || die 'Odmowa odzyskania niezweryfikowanego kontenera restore drillu'
  done
  collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" || return 1
  for id in "${ids[@]}"; do
    labels="$(run_cleanup_command docker volume inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}|{{ index .Labels "com.docker.compose.project" }}|{{ index .Labels "com.predikta.restore-drill.probe" }}' "$id")" || return 1
    IFS='|' read -r name instance run_id project probe_id <<< "$labels"
    { is_valid_run_id "$run_id" && [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$project" = "${INSTANCE_PROJECT_NAME}_restore_drill_${run_id}" ] && { [ "$name" = "restore-drill-postgres-${run_id}" ] || [ "$name" = "restore-drill-payload-${run_id}" ]; }; } || is_verified_probe_volume "$name" "$instance" "$run_id" "$project" "$probe_id" || die 'Odmowa odzyskania niezweryfikowanego wolumenu restore drillu'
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
  result="$(run_with_deadline docker inspect --format '{{json .Config.Healthcheck.Test}}' "$container_id")" || die 'Przekroczono deadline podczas inspekcji healthchecku scratch PostgreSQL'
  if ! SCRATCH_DB_HEALTHCHECK_TEST="$result" node --input-type=module >/dev/null <<'NODE'
try {
  const expected = ["CMD-SHELL", `psql -X --no-psqlrc -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -tAc "SELECT CASE WHEN (SELECT count(*) FROM pg_roles WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin', 'supabase_functions_admin')) = 3 AND EXISTS (SELECT 1 FROM pg_database WHERE datname = '_supabase') AND EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = '_realtime') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_admin' AND rolsuper) THEN 1 ELSE 0 END" 2>/dev/null | grep -qx 1`];
  const actual = JSON.parse(process.env.SCRATCH_DB_HEALTHCHECK_TEST ?? "");
  if (!Array.isArray(actual) || actual.length !== expected.length || actual.some((value, index) => value !== expected[index])) process.exit(1);
} catch {
  process.exit(1);
}
NODE
  then
    die 'Kontener scratch PostgreSQL ma nieoczekiwany healthcheck'
  fi
  result="$(run_with_deadline docker inspect --format '{{range .NetworkSettings.Ports}}{{range .}}{{.HostPort}}{{end}}{{end}}' "$container_id")" || die 'Przekroczono deadline podczas inspekcji portów scratch PostgreSQL'
  [ -z "$result" ] || die 'Kontener scratch PostgreSQL nie może publikować portów'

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

assert_scratch_runner_container() {
  local -a container_ids networks mounts
  local container_id metadata result mount_type mount_name mount_destination mount_source mount_rw
  local payload_mounts=0 script_mounts=0

  result="$(run_with_deadline docker ps -q --filter "label=com.docker.compose.project=$RUN_PROJECT" --filter "label=com.docker.compose.service=restore-drill-runner")" || die 'Przekroczono deadline podczas walidacji scratch runnera'
  container_ids=()
  [ -z "$result" ] || mapfile -t container_ids <<< "$result"
  [ "${#container_ids[@]}" -eq 1 ] || die 'Wymagany jest dokładnie jeden aktywny kontener scratch runnera'
  container_id="${container_ids[0]}"

  metadata="$(run_with_deadline docker inspect --format '{{.Image}}|{{.State.Running}}|{{.HostConfig.ReadonlyRootfs}}|{{.Config.User}}|{{ index .Config.Labels "com.predikta.restore-drill.instance" }}|{{ index .Config.Labels "com.predikta.restore-drill.run" }}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}' "$container_id")" || die 'Przekroczono deadline podczas inspekcji scratch runnera'
  [ "$metadata" = "${RESTORE_DRILL_API_IMAGE_ID}|true|true|${RESTORE_DRILL_WORKER_UID}:${RESTORE_DRILL_WORKER_GID}|${INSTANCE_PROJECT_NAME}|${RUN_ID}|${RUN_PROJECT}|restore-drill-runner" ] || die 'Kontener scratch runnera ma nieoczekiwany obraz, stan, uprawnienia lub etykiety'

  [ -n "$RUN_ENV_FILE" ] && [ -f "$RUN_ENV_FILE" ] && [ ! -L "$RUN_ENV_FILE" ] && [ "$(stat -c '%u' "$RUN_ENV_FILE")" = "$(id -u)" ] && [ "$(stat -c '%a' "$RUN_ENV_FILE")" = "600" ] || die 'Plik środowiska scratch runnera jest niebezpieczny'
  if ! {
    printf '%s' '{"imageEnv":'
    run_with_deadline docker image inspect --format '{{json .Config.Env}}' "$RESTORE_DRILL_API_IMAGE_ID"
    printf '%s' ',"container":'
    run_with_deadline docker inspect "$container_id"
    printf '%s' '}'
  } | RUN_ENV_FILE="$RUN_ENV_FILE" RUNNER_WORKER_UID="$RESTORE_DRILL_WORKER_UID" RUNNER_WORKER_GID="$RESTORE_DRILL_WORKER_GID" node --input-type=module -e '
import { lstatSync, readFileSync } from "node:fs";

try {
  const runEnvFile = process.env.RUN_ENV_FILE;
  const stat = lstatSync(runEnvFile);
  if (!stat.isFile() || stat.isSymbolicLink()) process.exit(1);
  const runEnvLines = readFileSync(runEnvFile, "utf8").split("\n").filter(Boolean);
  const runEnv = new Map();
  for (const line of runEnvLines) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (!match || runEnv.has(match[1])) process.exit(1);
    runEnv.set(match[1], match[2]);
  }
  const expected = new Map([
    ["POSTGRES_HOST", "restore-drill-db"],
    ["POSTGRES_PORT", runEnv.get("POSTGRES_PORT")],
    ["POSTGRES_PASSWORD", runEnv.get("RESTORE_DRILL_SCRATCH_PASSWORD")],
    ["RESTORE_DRILL_RUN_ID", runEnv.get("RESTORE_DRILL_RUN_ID")],
  ]);
  if ([...expected.values()].some((value) => typeof value !== "string")) process.exit(1);

  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  const inspection = JSON.parse(input);
  const parseEnvironment = (entries) => {
    if (!Array.isArray(entries)) process.exit(1);
    const environment = new Map();
    for (const entry of entries) {
      const match = typeof entry === "string" ? entry.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s) : null;
      if (!match || environment.has(match[1])) process.exit(1);
      environment.set(match[1], match[2]);
    }
    return environment;
  };
  const baseEnvironment = parseEnvironment(inspection?.imageEnv);
  const inspected = inspection?.container;
  if (!Array.isArray(inspected) || inspected.length !== 1) process.exit(1);
  const config = inspected[0]?.Config;
  const hostConfig = inspected[0]?.HostConfig;
  const exact = (actual, expectedValues) => Array.isArray(actual) && actual.length === expectedValues.length && actual.every((value, index) => value === expectedValues[index]);
  if (!config || !exact(config.Cmd, ["sleep", "infinity"]) || !exact(config.Healthcheck?.Test, ["NONE"]) || !Array.isArray(config.Env)) process.exit(1);
  const expectedTmpfs = { "/tmp": `rw,size=16m,mode=0700,uid=${process.env.RUNNER_WORKER_UID},gid=${process.env.RUNNER_WORKER_GID}` };
  if (!hostConfig?.Tmpfs || Object.keys(hostConfig.Tmpfs).length !== 1 || hostConfig.Tmpfs["/tmp"] !== expectedTmpfs["/tmp"]) process.exit(1);

  const environment = parseEnvironment(config.Env);
  for (const [name, value] of expected) baseEnvironment.set(name, value);
  if (environment.size !== baseEnvironment.size) process.exit(1);
  for (const [name, value] of baseEnvironment) {
    if (environment.get(name) !== value) process.exit(1);
  }
  for (const [name, value] of expected) {
    if (environment.get(name) !== value) process.exit(1);
  }
  for (const name of environment.keys()) {
    if (name.startsWith("S3_") || name.startsWith("BACKUP_") || ["RESTORE_DRILL_REPORT_TOKEN", "SUPABASE_SERVICE_ROLE_KEY", "JWT_SECRET", "POSTGRES_PASSWORD_URI", "BOOTSTRAP_CONFIG_ENCRYPTION_KEY"].includes(name)) process.exit(1);
  }
} catch {
  process.exit(1);
}
' >/dev/null; then
    die 'Kontener scratch runnera ma nieoczekiwane polecenie, healthcheck lub środowisko runtime'
  fi

  result="$(run_with_deadline docker inspect --format '{{range .NetworkSettings.Ports}}{{range .}}{{.HostPort}}{{end}}{{end}}' "$container_id")" || die 'Przekroczono deadline podczas inspekcji portów scratch runnera'
  [ -z "$result" ] || die 'Kontener scratch runnera nie może publikować portów'

  result="$(run_with_deadline docker inspect --format '{{range .Mounts}}{{printf "%s|%s|%s|%s|%t\n" .Type .Name .Destination .Source .RW}}{{end}}' "$container_id")" || die 'Przekroczono deadline podczas inspekcji mountów scratch runnera'
  mounts=()
  [ -z "$result" ] || mapfile -t mounts <<< "$result"
  [ "${#mounts[@]}" -eq 10 ] || die 'Kontener scratch runnera musi mieć wyłącznie zweryfikowane pliki i payload tylko do odczytu'
  for result in "${mounts[@]}"; do
    IFS='|' read -r mount_type mount_name mount_destination mount_source mount_rw <<< "$result"
    case "$mount_type" in
      volume)
        [ "$mount_name" = "restore-drill-payload-${RUN_ID}" ] && [ "$mount_destination" = "/payload" ] && [ "$mount_rw" = false ] || die 'Kontener scratch runnera ma nieoczekiwany mount payloadu'
        payload_mounts=$((payload_mounts + 1))
        ;;
      bind)
        [ -z "$mount_name" ] && [ "$mount_rw" = false ] || die 'Kontener scratch runnera ma niedozwolony mount pliku'
        case "${mount_source}|${mount_destination}" in
          "$DEPLOY_DIR/scripts/restore-drill-runner.sh|/app/deploy/scripts/restore-drill-runner.sh"|\
          "$DEPLOY_DIR/scripts/lib/pg-restore-diagnostic-parser.mjs|/app/deploy/scripts/lib/pg-restore-diagnostic-parser.mjs"|\
          "$DEPLOY_DIR/scripts/lib/restore-drill-verify-diagnostic-parser.mjs|/app/deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs"|\
          "$DEPLOY_DIR/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs|/app/deploy/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs"|\
          "$DEPLOY_DIR/scripts/lib/restore-drill-toc-filter.mjs|/app/deploy/scripts/lib/restore-drill-toc-filter.mjs"|\
          "$DEPLOY_DIR/scripts/lib/restore-drill-bootstrap.sql|/app/deploy/scripts/lib/restore-drill-bootstrap.sql"|\
          "$DEPLOY_DIR/scripts/lib/restore-drill-technical-acl.sql|/app/deploy/scripts/lib/restore-drill-technical-acl.sql"|\
          "$DEPLOY_DIR/scripts/lib/restore-drill-technical-acl-verify.sql|/app/deploy/scripts/lib/restore-drill-technical-acl-verify.sql"|\
          "$DEPLOY_DIR/scripts/lib/restore-drill-verify.sql|/app/deploy/scripts/lib/restore-drill-verify.sql")
            script_mounts=$((script_mounts + 1))
            ;;
          *) die 'Kontener scratch runnera ma niedozwolony mount pliku' ;;
        esac
        ;;
      *) die 'Kontener scratch runnera ma niedozwolony mount' ;;
    esac
  done
  [ "$payload_mounts" -eq 1 ] && [ "$script_mounts" -eq 9 ] || die 'Kontener scratch runnera ma zduplikowany mount pliku'

  result="$(run_with_deadline docker inspect --format '{{range $name, $_ := .NetworkSettings.Networks}}{{println $name}}{{end}}' "$container_id")" || die 'Przekroczono deadline podczas inspekcji sieci scratch runnera'
  networks=()
  [ -z "$result" ] || mapfile -t networks <<< "$result"
  [ "${#networks[@]}" -eq 1 ] && [ "${networks[0]}" = "restore-drill-scratch-${RUN_ID}" ] || die 'Kontener scratch runnera ma niedozwoloną sieć'
}

assert_api_preflight_containers() {
  local result id image running instance run_id project service container_name
  local -a container_ids
  local -A seen_services=()

  result="$(run_with_deadline docker ps -aq --filter "label=com.docker.compose.project=$RUN_PROJECT")" || die 'Przekroczono deadline podczas walidacji kontenerów preflight API'
  container_ids=()
  [ -z "$result" ] || mapfile -t container_ids <<< "$result"
  [ "${#container_ids[@]}" -eq 2 ] || die 'Preflight API wymaga dokładnie kontenerów fetchera i runnera'
  for id in "${container_ids[@]}"; do
    result="$(run_with_deadline docker inspect --format '{{.Image}}|{{.State.Running}}|{{ index .Config.Labels "com.predikta.restore-drill.instance" }}|{{ index .Config.Labels "com.predikta.restore-drill.run" }}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}|{{.Name}}' "$id")" || die 'Przekroczono deadline podczas inspekcji kontenera preflight API'
    IFS='|' read -r image running instance run_id project service container_name <<< "$result"
    [ "$image" = "$RESTORE_DRILL_API_IMAGE_ID" ] && [ "$running" = false ] && [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$run_id" = "$RUN_ID" ] && [ "$project" = "$RUN_PROJECT" ] && [ "$container_name" = "/${RUN_PROJECT}-${service}-preflight" ] || die 'Kontener preflight API ma nieoczekiwany obraz, stan lub etykiety'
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

run_restore_drill_static_compose() {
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
    docker compose --project-name "$RUN_PROJECT" --env-file "$STATIC_COMPOSE_ENV_FILE" \
      -f "${DEPLOY_DIR}/compose.restore-drill.yaml" "$@"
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
  run_restore_drill_static_compose config --format json 2>/dev/null |
    node "${SCRIPT_DIR}/lib/restore-drill-compose-guard.mjs" >/dev/null ||
    die 'Renderowana konfiguracja Compose restore drillu jest niebezpieczna'
}

verify_restore_drill_bundle() {
  RESTORE_DRILL_BUNDLE_ROOT="$PROJECT_ROOT" node "${SCRIPT_DIR}/lib/restore-drill-bundle-verify.mjs" >/dev/null ||
    die 'Bundle restore drillu jest niebezpieczny lub niezgodny z manifestem'
}

prepare_static_compose_env() {
  STATIC_COMPOSE_ENV_FILE="${SCRATCH_TMP_DIR}/static-${RUN_ID}.env"
  (set -o noclobber; : > "$STATIC_COMPOSE_ENV_FILE") || die 'Nie można utworzyć bezsekretowego pliku renderowania Compose restore drillu'
  chmod 600 "$STATIC_COMPOSE_ENV_FILE" || die 'Nie można zabezpieczyć bezsekretowego pliku renderowania Compose restore drillu'
  printf '%s\n' \
    "RESTORE_DRILL_RUN_ID=$RUN_ID" \
    "RESTORE_DRILL_INSTANCE_PROJECT=$INSTANCE_PROJECT_NAME" \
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
    "RESTORE_DRILL_POSTGRES_TMPFS_BYTES=$RESTORE_DRILL_POSTGRES_TMPFS_BYTES" > "$STATIC_COMPOSE_ENV_FILE" ||
    die 'Nie można zapisać bezsekretowego pliku renderowania Compose restore drillu'
}

export_static_compose_guard_inputs() {
  export RESTORE_DRILL_DEPLOY_DIR="$DEPLOY_DIR"
  export RESTORE_DRILL_EXPECTED_RUN_ID="$RUN_ID"
  export RESTORE_DRILL_EXPECTED_INSTANCE="$INSTANCE_PROJECT_NAME"
  export RESTORE_DRILL_EXPECTED_PROJECT="$RUN_PROJECT"
  export RESTORE_DRILL_EXPECTED_WORK_DIR="$WORK_DIR"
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
}

clear_static_compose_guard_inputs() {
  unset RESTORE_DRILL_DEPLOY_DIR RESTORE_DRILL_EXPECTED_RUN_ID RESTORE_DRILL_EXPECTED_INSTANCE RESTORE_DRILL_EXPECTED_PROJECT RESTORE_DRILL_EXPECTED_WORK_DIR RESTORE_DRILL_EXPECTED_API_IMAGE RESTORE_DRILL_EXPECTED_POSTGRES_IMAGE RESTORE_DRILL_EXPECTED_POSTGRES_PORT RESTORE_DRILL_EXPECTED_JWT_EXPIRY RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_BYTES RESTORE_DRILL_EXPECTED_MAX_DECOMPRESSED_BYTES RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_FILES RESTORE_DRILL_EXPECTED_MAX_BACKUP_AGE_SECONDS RESTORE_DRILL_EXPECTED_PAYLOAD_TMPFS_BYTES RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES RESTORE_DRILL_EXPECTED_WORKER_UID RESTORE_DRILL_EXPECTED_WORKER_GID
  rm -f -- "$STATIC_COMPOSE_ENV_FILE" || die 'Nie można usunąć bezsekretowego pliku renderowania Compose restore drillu'
  STATIC_COMPOSE_ENV_FILE=""
}

assert_verified_work_dirs() {
  local directory run_id
  assert_safe_work_root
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
  files=("$SCRATCH_TMP_DIR"/run-*.env "$SCRATCH_TMP_DIR"/static-*.env)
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
  files=("$SCRATCH_TMP_DIR"/run-*.env "$SCRATCH_TMP_DIR"/static-*.env)
  work_dirs=("$WORK_PARENT"/run-*)
  shopt -u nullglob
  [ "${#files[@]}" -eq 0 ] && [ "${#work_dirs[@]}" -eq 0 ]
}

drill_health_set() {
  backup_health_set "$BACKUP_HEALTH_FILE" "$1" "$2"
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

is_safe_pg_restore_diagnostic_line() {
  local error_class missing_role_kind missing_role_sha256 missing_object_kind missing_object_sha256
  [[ "$1" =~ ^pg_restore_exit=(unknown|[1-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])\ sqlstate=([0-9A-Z]{5}|unknown)\ toc_id=([0-9]+|unknown)\ toc_kind=(EXTENSION|SCHEMA|TABLE|TABLE_DATA|FUNCTION|ACL|DEFAULT_ACL|TRIGGER|CONSTRAINT|UNKNOWN)\ error_class=(ownership|permission|dependency|missing_role|duplicate|missing_object|unsupported|connection|invalid_dump|unknown)\ missing_role_kind=([a-z_]+)\ missing_role_sha256=([a-f0-9]{64}|unknown)\ missing_object_kind=(schema|relation|function|extension|type|database|publication|language|sequence|constraint|unknown)\ missing_object_sha256=([a-f0-9]{64}|unknown)$ ]] || return 1
  error_class="${BASH_REMATCH[5]}"
  missing_role_kind="${BASH_REMATCH[6]}"
  missing_role_sha256="${BASH_REMATCH[7]}"
  missing_object_kind="${BASH_REMATCH[8]}"
  missing_object_sha256="${BASH_REMATCH[9]}"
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

is_safe_verify_line() {
  [ "$1" = unknown ] && return 0
  [[ "$1" =~ ^[1-9][0-9]*$ ]] && [ "$1" -le 100000 ]
}

validate_restore_drill_trusted_sql_file() {
  local path="$1" owner group mode size
  [ -f "$path" ] && [ ! -L "$path" ] || return 1
  owner="$(stat -c '%u' -- "$path" 2>/dev/null)" || return 1
  group="$(stat -c '%g' -- "$path" 2>/dev/null)" || return 1
  mode="$(stat -c '%a' -- "$path" 2>/dev/null)" || return 1
  size="$(stat -c '%s' -- "$path" 2>/dev/null)" || return 1
  [ "$owner" = "$RESTORE_DRILL_TRUSTED_SQL_OWNER_UID" ] && [ "$group" = "$RESTORE_DRILL_TRUSTED_SQL_OWNER_GID" ] &&
    [ "$mode" = "$RESTORE_DRILL_TRUSTED_SQL_MODE" ] && [[ "$size" =~ ^[0-9]+$ ]] && [ "$size" -le "$RESTORE_DRILL_TRUSTED_SQL_MAX_BYTES" ]
}

is_safe_verify_diagnostic_line() {
  local code detail policy_id policy_table policy_kind line
  [[ "$1" =~ ^stage=verify\ result=failed\ code=(invalid_expectations|verifier_missing|invalid_jwt_marker|invalid_jwt_expiry_marker|verification_failed)(\ detail=([a-z0-9_]+)(\ policy_id=([a-z0-9_]+))?(\ table=([a-z_]+)\ kind=([a-z_]+))?\ line=(unknown|[1-9][0-9]*))?$ ]] || return 1
  code="${BASH_REMATCH[1]}"
  detail="${BASH_REMATCH[3]:-}"
  policy_id="${BASH_REMATCH[5]:-}"
  policy_table="${BASH_REMATCH[7]:-}"
  policy_kind="${BASH_REMATCH[8]:-}"
  line="${BASH_REMATCH[9]:-}"
  if [ "$code" != verification_failed ]; then
    [ -z "$detail" ] && [ -z "$line" ]
    return
  fi
  [ -n "$detail" ] && [ -n "$line" ] || return 1
  is_safe_verify_line "$line" || return 1
  if [ "$detail" = unknown ]; then
    return
  fi
  is_fixed_verify_internal_detail "$detail" && [ -z "$policy_id" ] && [ -z "$policy_table" ] && [ -z "$policy_kind" ] && return 0
  if [ "$detail" = restore_drill_critical_policy_predicate_mismatch ]; then
    is_allowlisted_critical_policy_id "$policy_id" && [ -z "$policy_table" ] && [ -z "$policy_kind" ] || return 1
  elif [ "$detail" = restore_drill_critical_policy_contract_mismatch ]; then
    [ -z "$policy_id" ] && is_allowlisted_critical_policy_table "$policy_table" && is_allowlisted_critical_policy_contract_kind "$policy_kind" || return 1
  elif [ -n "$policy_id" ] || [ -n "$policy_table" ] || [ -n "$policy_kind" ]; then
    return 1
  fi
  [[ "$detail" =~ ^restore_drill_[a-z0-9_]{1,96}$ ]] || return 1
  validate_restore_drill_trusted_sql_file "$RESTORE_DRILL_VERIFIER_PATH" &&
    validate_restore_drill_trusted_sql_file "$RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_PATH" || return 1
  if [ "$detail" = restore_drill_critical_policy_predicate_mismatch ]; then
    grep -Fq -- "RAISE EXCEPTION '$detail policy_id=%'" "$RESTORE_DRILL_VERIFIER_PATH"
  elif [ "$detail" = restore_drill_critical_policy_contract_mismatch ]; then
    grep -Fq -- "RAISE EXCEPTION '$detail table=% kind=" "$RESTORE_DRILL_VERIFIER_PATH"
  else
    grep -Fq -- "RAISE EXCEPTION '$detail'" "$RESTORE_DRILL_VERIFIER_PATH" ||
      grep -Fq -- "RAISE EXCEPTION '$detail'" "$RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_PATH"
  fi
}

is_safe_bootstrap_diagnostic_line() {
  [ "$1" = "stage=restore result=failed code=bootstrap_failed" ]
}

is_safe_toc_failure_line() {
  case "$1" in
    "stage=restore result=failed code=toc_filter_failed"|"stage=restore result=failed code=toc_tmp_failed"|"stage=restore result=failed code=toc_list_failed") return 0 ;;
    *) return 1 ;;
  esac
}

is_safe_technical_acl_failure_line() {
  local detail
  [ "$1" = "stage=restore result=failed code=technical_acl_contract_failed" ] && return 0
  [ "$1" = "stage=restore result=failed code=technical_acl_failed" ] && return 0
  [[ "$1" =~ ^stage=restore\ phase=technical_acl\ result=failed\ code=technical_acl_failed\ detail=(unknown|restore_drill_[a-z0-9_]{1,96})$ ]] || return 1
  detail="${BASH_REMATCH[1]}"
  [ "$detail" = unknown ] && return 0
  validate_restore_drill_trusted_sql_file "$RESTORE_DRILL_TECHNICAL_ACL_PATH" &&
    validate_restore_drill_trusted_sql_file "$RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_PATH" || return 1
  grep -Fq -- "RAISE EXCEPTION '$detail'" "$RESTORE_DRILL_TECHNICAL_ACL_PATH" ||
    grep -Fq -- "RAISE EXCEPTION '$detail'" "$RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_PATH"
}

is_safe_restore_diagnostic_line() {
  is_safe_pg_restore_diagnostic_line "$1" || is_safe_verify_diagnostic_line "$1" || is_safe_bootstrap_diagnostic_line "$1" || is_safe_toc_failure_line "$1" || is_safe_technical_acl_failure_line "$1"
}

parse_restore_failure_output() {
  local -a lines
  mapfile -t lines <<< "$1"
  [ "${#lines[@]}" -eq 2 ] || return 1
  is_safe_pg_restore_diagnostic_line "${lines[0]}" || return 1
  [ "${lines[1]}" = "stage=restore result=failed code=pg_restore_failed" ] || return 1
  RESTORE_DIAGNOSTIC_LINE="${lines[0]}"
}

parse_verify_failure_output() {
  is_safe_verify_diagnostic_line "$1" || return 1
  RESTORE_DIAGNOSTIC_LINE="$1"
}

parse_bootstrap_failure_output() {
  is_safe_bootstrap_diagnostic_line "$1" || return 1
  RESTORE_DIAGNOSTIC_LINE="$1"
}

parse_toc_failure_output() {
  is_safe_toc_failure_line "$1" || return 1
  RESTORE_DIAGNOSTIC_LINE="$1"
}

parse_technical_acl_failure_output() {
  is_safe_technical_acl_failure_line "$1" || return 1
  RESTORE_DIAGNOSTIC_LINE="$1"
}

is_safe_payload_failure_output() {
  [[ "$1" =~ ^stage=payload\ result=failed\ code=(unsafe_directory|missing_dump|missing_marker|missing_expectations|invalid_marker)$ ]]
}

is_safe_prepare_failure_output() {
  [[ "$1" =~ ^stage=prepare\ result=failed\ code=[a-z_]+$ ]]
}

is_expected_restore_success_output() {
  [ "$1" = "stage=restore result=success" ]
}

run_diagnostic_cleanup_command() {
  local timeout_seconds="${RESTORE_DRILL_CLEANUP_TIMEOUT_SECONDS:-30}"
  [ "$timeout_seconds" -le 5 ] || timeout_seconds=5
  timeout --foreground --kill-after=30s --signal=TERM "${timeout_seconds}s" "$@"
}

prepare_restore_diagnostic_lock() {
  RESTORE_DIAGNOSTIC_LOCK_FILE="${AUDIT_OUTBOX_DIR}/restore-diagnostic.lock" run_diagnostic_cleanup_command node --input-type=module <<'NODE'
import { closeSync, constants, fstatSync, lstatSync, openSync } from "node:fs";
import { dirname } from "node:path";

const lock = process.env.RESTORE_DIAGNOSTIC_LOCK_FILE ?? "";
let descriptor = -1;
try {
  if (!lock) process.exit(1);
  const directory = dirname(lock);
  const directoryStat = lstatSync(directory);
  if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() || directoryStat.uid !== process.getuid() || (directoryStat.mode & 0o777) !== 0o700) process.exit(1);
  try {
    descriptor = openSync(lock, constants.O_RDWR | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  } catch (error) {
    if (error?.code !== "EEXIST") throw error;
    descriptor = openSync(lock, constants.O_RDWR | constants.O_NOFOLLOW);
  }
  const fileStat = fstatSync(descriptor);
  const pathStat = lstatSync(lock);
  if (!fileStat.isFile() || fileStat.uid !== process.getuid() || fileStat.nlink !== 1 || (fileStat.mode & 0o777) !== 0o600 || pathStat.isSymbolicLink() || pathStat.dev !== fileStat.dev || pathStat.ino !== fileStat.ino) process.exit(1);
} catch {
  process.exitCode = 1;
} finally {
  if (descriptor !== -1) closeSync(descriptor);
}
NODE
}

with_restore_diagnostic_lock() {
  local lock_wait="${RESTORE_DRILL_CLEANUP_TIMEOUT_SECONDS:-30}" lock_status
  [ "$lock_wait" -le 5 ] || lock_wait=5
  prepare_restore_diagnostic_lock || return 1
  RESTORE_DIAGNOSTIC_LOCK_FILE="${AUDIT_OUTBOX_DIR}/restore-diagnostic.lock"
  exec {RESTORE_DIAGNOSTIC_LOCK_FD}<>"$RESTORE_DIAGNOSTIC_LOCK_FILE" || return 1
  RESTORE_DIAGNOSTIC_LOCK_FILE="$RESTORE_DIAGNOSTIC_LOCK_FILE" run_diagnostic_cleanup_command node --input-type=module - 3<&"$RESTORE_DIAGNOSTIC_LOCK_FD" <<'NODE' || {
import { fstatSync, lstatSync } from "node:fs";

try {
  const lock = process.env.RESTORE_DIAGNOSTIC_LOCK_FILE ?? "";
  const descriptor = fstatSync(3);
  const path = lstatSync(lock);
  if (!descriptor.isFile() || descriptor.uid !== process.getuid() || descriptor.nlink !== 1 || (descriptor.mode & 0o777) !== 0o600 || path.isSymbolicLink() || path.dev !== descriptor.dev || path.ino !== descriptor.ino) process.exit(1);
} catch {
  process.exitCode = 1;
}
NODE
    exec {RESTORE_DIAGNOSTIC_LOCK_FD}>&-
    return 1
  }
  flock -w "$lock_wait" "$RESTORE_DIAGNOSTIC_LOCK_FD" || { exec {RESTORE_DIAGNOSTIC_LOCK_FD}>&-; return 1; }
  "$@"
  lock_status=$?
  flock -u "$RESTORE_DIAGNOSTIC_LOCK_FD" || lock_status=1
  exec {RESTORE_DIAGNOSTIC_LOCK_FD}>&-
  return "$lock_status"
}

write_restore_diagnostic_locked() {
  # The outbox was descriptor-verified before this point; same-UID attackers are out of scope.
  RESTORE_DIAGNOSTIC_FILE="$RESTORE_DIAGNOSTIC_FILE" RESTORE_DIAGNOSTIC_LINE="$1" RESTORE_DRILL_VERIFIER_SOURCE_PATH="${RESTORE_DRILL_VERIFIER_PATH:-}" RESTORE_DRILL_TECHNICAL_ACL_SOURCE_PATH="${RESTORE_DRILL_TECHNICAL_ACL_PATH:-}" RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_SOURCE_PATH="${RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_PATH:-}" RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_MAX_BYTES="${RESTORE_DRILL_TRUSTED_SQL_MAX_BYTES:-1048576}" RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_MODE="${RESTORE_DRILL_TRUSTED_SQL_MODE:-644}" RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_OWNER_GID="${RESTORE_DRILL_TRUSTED_SQL_OWNER_GID:-0}" RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_OWNER_UID="${RESTORE_DRILL_TRUSTED_SQL_OWNER_UID:-0}" RESTORE_DIAGNOSTIC_PARENT_DEVICE="${RESTORE_DIAGNOSTIC_PARENT_DEVICE:-}" RESTORE_DIAGNOSTIC_PARENT_INODE="${RESTORE_DIAGNOSTIC_PARENT_INODE:-}" run_diagnostic_cleanup_command node --input-type=module <<'NODE'
import { closeSync, constants, fchmodSync, fsyncSync, fstatSync, lstatSync, openSync, readFileSync, readSync, renameSync, unlinkSync, writeSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { createHash, randomBytes } from "node:crypto";

const diagnostic = process.env.RESTORE_DIAGNOSTIC_LINE ?? "";
const target = process.env.RESTORE_DIAGNOSTIC_FILE ?? "";
const missingRoleKinds = new Set([
  "anon", "authenticated", "authenticator", "dashboard_user", "pgbouncer", "postgres", "service_role",
  "supabase_admin", "supabase_auth_admin", "supabase_functions_admin", "supabase_read_only_user",
  "supabase_realtime_admin", "supabase_replication_admin", "supabase_storage_admin", "pgsodium_keyholder",
  "pgsodium_keyiduser", "pgsodium_keymaker",
]);
const pgRestoreDiagnostic = diagnostic.match(/^pg_restore_exit=(unknown|[1-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5]) sqlstate=(?:[0-9A-Z]{5}|unknown) toc_id=(?:[0-9]+|unknown) toc_kind=(?:EXTENSION|SCHEMA|TABLE|TABLE_DATA|FUNCTION|ACL|DEFAULT_ACL|TRIGGER|CONSTRAINT|UNKNOWN) error_class=(ownership|permission|dependency|missing_role|duplicate|missing_object|unsupported|connection|invalid_dump|unknown) missing_role_kind=([a-z_]+) missing_role_sha256=([a-f0-9]{64}|unknown) missing_object_kind=(schema|relation|function|extension|type|database|publication|language|sequence|constraint|unknown) missing_object_sha256=([a-f0-9]{64}|unknown)$/);
const isSafeMissingRoleMetadata = (errorClass, kind, sha256) => {
  if (errorClass !== "missing_role") return kind === "unknown" && sha256 === "unknown";
  if (kind === "unknown") return sha256 === "unknown" || /^[a-f0-9]{64}$/.test(sha256);
  return missingRoleKinds.has(kind) && sha256 === createHash("sha256").update(kind, "utf8").digest("hex");
};
const isSafeMissingObjectMetadata = (errorClass, kind, sha256) => {
  if (errorClass !== "missing_object") return kind === "unknown" && sha256 === "unknown";
  if (kind === "unknown") return sha256 === "unknown";
  return new Set(["schema", "relation", "function", "extension", "type", "database", "publication", "language", "sequence", "constraint"]).has(kind) && /^[a-f0-9]{64}$/.test(sha256);
};
const fixedVerifyInternalDetails = new Set([
  "verify_internal_undefined_function", "verify_internal_undefined_table", "verify_internal_undefined_column",
  "verify_internal_datatype", "verify_internal_constraint", "verify_internal_permission", "verify_internal_syntax",
  "verify_internal_plpgsql", "verify_internal_unknown",
]);
const criticalPolicyIds = new Set([
  "user_roles_read", "permissions_read", "permissions_manage", "role_permissions_read", "role_permissions_manage",
  "app_settings_read", "app_settings_manage", "auth_providers_read", "auth_providers_manage", "smtp_settings_read",
  "smtp_settings_manage", "webhooks_read", "webhooks_manage", "setting_history_read", "audit_logs_admin_read",
  "audit_logs_owner_read", "profiles_read", "profiles_update", "profiles_insert", "notifications_read",
  "notifications_update", "notifications_insert", "user_draw_journal_manage",
]);
const criticalPolicyTables = new Set([
  "user_roles", "permissions", "role_permissions", "app_settings", "auth_providers", "smtp_settings", "webhooks",
  "setting_history", "audit_logs", "profiles", "notifications", "user_draw_journal", "unknown",
]);
const criticalPolicyContractKinds = new Set(["extra", "missing", "attribute"]);
const verifyDiagnostic = diagnostic.match(/^stage=verify result=failed code=(invalid_expectations|verifier_missing|invalid_jwt_marker|invalid_jwt_expiry_marker|verification_failed)(?: detail=(restore_drill_[a-z0-9_]{1,96}|verify_internal_(?:undefined_function|undefined_table|undefined_column|datatype|constraint|permission|syntax|plpgsql|unknown)|unknown)(?: policy_id=([a-z0-9_]+))?(?: table=([a-z_]+) kind=([a-z_]+))? line=(unknown|[1-9][0-9]*))?$/);
const technicalAclDiagnostic = diagnostic.match(/^stage=restore phase=technical_acl result=failed code=technical_acl_failed detail=(unknown|restore_drill_[a-z0-9_]{1,96})$/);
const isSafeVerifyDetail = (detail, policyId, policyTable, policyKind) => {
  if (detail === "unknown") return policyId === undefined && policyTable === undefined && policyKind === undefined;
  if (fixedVerifyInternalDetails.has(detail)) return policyId === undefined && policyTable === undefined && policyKind === undefined;
  if (detail === "restore_drill_critical_policy_predicate_mismatch") {
    if (!criticalPolicyIds.has(policyId) || policyTable !== undefined || policyKind !== undefined) return false;
  } else if (detail === "restore_drill_critical_policy_contract_mismatch") {
    if (policyId !== undefined || !criticalPolicyTables.has(policyTable) || !criticalPolicyContractKinds.has(policyKind)) return false;
  } else if (policyId !== undefined || policyTable !== undefined || policyKind !== undefined) return false;
  if (!/^restore_drill_[a-z0-9_]{1,96}$/.test(detail)) return false;
  const maxBytes = Number(process.env.RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_MAX_BYTES);
  const modeText = process.env.RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_MODE ?? "";
  const mode = /^[0-7]{3,4}$/.test(modeText) ? Number.parseInt(modeText, 8) : Number.NaN;
  const ownerUid = Number(process.env.RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_OWNER_UID);
  const ownerGid = Number(process.env.RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_OWNER_GID);
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || !Number.isSafeInteger(mode) || !Number.isSafeInteger(ownerUid) || !Number.isSafeInteger(ownerGid)) return false;
  const verifier = process.env.RESTORE_DRILL_VERIFIER_SOURCE_PATH ?? "";
  const technicalAclVerifier = process.env.RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_SOURCE_PATH ?? "";
  const isTrustedSql = (path) => {
    const stat = lstatSync(path);
    return stat.isFile() && !stat.isSymbolicLink() && stat.uid === ownerUid && stat.gid === ownerGid && (stat.mode & 0o777) === mode && stat.size <= maxBytes;
  };
  if (!isTrustedSql(verifier) || !isTrustedSql(technicalAclVerifier)) return false;
  if (detail === "restore_drill_critical_policy_predicate_mismatch") {
    return readFileSync(verifier, "utf8").includes(`RAISE EXCEPTION '${detail} policy_id=%'`);
  }
  if (detail === "restore_drill_critical_policy_contract_mismatch") {
    return readFileSync(verifier, "utf8").includes(`RAISE EXCEPTION '${detail} table=% kind=`);
  }
  return readFileSync(verifier, "utf8").includes(`RAISE EXCEPTION '${detail}'`) ||
    readFileSync(technicalAclVerifier, "utf8").includes(`RAISE EXCEPTION '${detail}'`);
};
const isSafeVerifyLine = (line) => line === "unknown" || (/^[1-9][0-9]*$/.test(line) && Number(line) <= 100000);
const safeVerifyDiagnostic = Boolean(verifyDiagnostic) && (
  verifyDiagnostic[1] === "verification_failed"
    ? typeof verifyDiagnostic[2] === "string" && typeof verifyDiagnostic[6] === "string" && isSafeVerifyDetail(verifyDiagnostic[2], verifyDiagnostic[3], verifyDiagnostic[4], verifyDiagnostic[5]) && isSafeVerifyLine(verifyDiagnostic[6])
    : verifyDiagnostic[2] === undefined && verifyDiagnostic[3] === undefined && verifyDiagnostic[4] === undefined && verifyDiagnostic[5] === undefined && verifyDiagnostic[6] === undefined
);
const isSafeTechnicalAclDetail = (detail) => {
  if (detail === "unknown") return true;
  const maxBytes = Number(process.env.RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_MAX_BYTES);
  const modeText = process.env.RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_MODE ?? "";
  const mode = /^[0-7]{3,4}$/.test(modeText) ? Number.parseInt(modeText, 8) : Number.NaN;
  const ownerUid = Number(process.env.RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_OWNER_UID);
  const ownerGid = Number(process.env.RESTORE_DRILL_DIAGNOSTIC_TRUSTED_SQL_OWNER_GID);
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || !Number.isSafeInteger(mode) || !Number.isSafeInteger(ownerUid) || !Number.isSafeInteger(ownerGid)) return false;
  const technicalAcl = process.env.RESTORE_DRILL_TECHNICAL_ACL_SOURCE_PATH ?? "";
  const technicalAclVerifier = process.env.RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_SOURCE_PATH ?? "";
  const isTrustedSql = (path) => {
    const stat = lstatSync(path);
    return stat.isFile() && !stat.isSymbolicLink() && stat.uid === ownerUid && stat.gid === ownerGid && (stat.mode & 0o777) === mode && stat.size <= maxBytes;
  };
  return isTrustedSql(technicalAcl) && isTrustedSql(technicalAclVerifier) && (
    readFileSync(technicalAcl, "utf8").includes(`RAISE EXCEPTION '${detail}'`) ||
    readFileSync(technicalAclVerifier, "utf8").includes(`RAISE EXCEPTION '${detail}'`)
  );
};
const safeDiagnostic = Boolean(
  pgRestoreDiagnostic && isSafeMissingRoleMetadata(pgRestoreDiagnostic[2], pgRestoreDiagnostic[3], pgRestoreDiagnostic[4]) && isSafeMissingObjectMetadata(pgRestoreDiagnostic[2], pgRestoreDiagnostic[5], pgRestoreDiagnostic[6]),
) || safeVerifyDiagnostic
  || diagnostic === "stage=restore result=failed code=bootstrap_failed"
  || diagnostic === "stage=restore result=failed code=toc_filter_failed"
  || diagnostic === "stage=restore result=failed code=toc_tmp_failed"
  || diagnostic === "stage=restore result=failed code=toc_list_failed"
  || diagnostic === "stage=restore result=failed code=technical_acl_contract_failed"
  || diagnostic === "stage=restore result=failed code=technical_acl_failed"
  || Boolean(technicalAclDiagnostic) && isSafeTechnicalAclDetail(technicalAclDiagnostic[1]);
let temporary = "";
let descriptor = -1;

try {
  if (!safeDiagnostic || !target) throw new Error("invalid diagnostic");
  const directory = dirname(target);
  const directoryStat = lstatSync(directory);
  if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() || directoryStat.uid !== process.getuid() || (directoryStat.mode & 0o777) !== 0o700 || ((process.env.RESTORE_DIAGNOSTIC_PARENT_DEVICE || process.env.RESTORE_DIAGNOSTIC_PARENT_INODE) && (`${directoryStat.dev}` !== process.env.RESTORE_DIAGNOSTIC_PARENT_DEVICE || `${directoryStat.ino}` !== process.env.RESTORE_DIAGNOSTIC_PARENT_INODE))) throw new Error("unsafe diagnostic parent");
  const inspectExisting = () => {
    try {
      const existing = lstatSync(target);
      if (!existing.isFile() || existing.isSymbolicLink() || existing.uid !== process.getuid() || existing.nlink !== 1 || (existing.mode & 0o777) !== 0o600) throw new Error("unsafe diagnostic target");
      return `${existing.dev}:${existing.ino}`;
    } catch (error) {
      if (error?.code === "ENOENT") return null;
      throw error;
    }
  };
  const existingBefore = inspectExisting();
  temporary = join(directory, `.${basename(target)}.${process.pid}.${randomBytes(16).toString("hex")}.tmp`);
  descriptor = openSync(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  fchmodSync(descriptor, 0o600);
  const payload = Buffer.from(`${diagnostic}\n`, "utf8");
  let offset = 0;
  while (offset < payload.length) {
    try {
      const written = writeSync(descriptor, payload, offset, payload.length - offset);
      if (written <= 0) throw new Error("short write");
      offset += written;
    } catch (error) {
      if (error?.code !== "EINTR") throw error;
    }
  }
  fsyncSync(descriptor);
  const temporaryStat = fstatSync(descriptor);
  if (!temporaryStat.isFile() || temporaryStat.uid !== process.getuid() || temporaryStat.nlink !== 1 || (temporaryStat.mode & 0o777) !== 0o600) throw new Error("unsafe temporary diagnostic");
  closeSync(descriptor);
  descriptor = -1;
  if (inspectExisting() !== existingBefore) throw new Error("diagnostic target changed");
  renameSync(temporary, target);
  temporary = "";
  descriptor = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW);
  const written = fstatSync(descriptor);
  const writtenPath = lstatSync(target);
  if (!written.isFile() || written.uid !== process.getuid() || written.nlink !== 1 || (written.mode & 0o777) !== 0o600 || written.dev !== writtenPath.dev || written.ino !== writtenPath.ino || written.size !== Buffer.byteLength(`${diagnostic}\n`)) throw new Error("diagnostic target changed after rename");
  const verifiedPayload = Buffer.alloc(written.size);
  let readOffset = 0;
  while (readOffset < verifiedPayload.length) {
    try {
      const count = readSync(descriptor, verifiedPayload, readOffset, verifiedPayload.length - readOffset, readOffset);
      if (count <= 0) throw new Error("short diagnostic read");
      readOffset += count;
    } catch (error) {
      if (error?.code !== "EINTR") throw error;
    }
  }
  const writtenAfter = fstatSync(descriptor);
  const writtenPathAfter = lstatSync(target);
  if (writtenAfter.dev !== written.dev || writtenAfter.ino !== written.ino || writtenAfter.size !== written.size || writtenPathAfter.isSymbolicLink() || writtenPathAfter.dev !== written.dev || writtenPathAfter.ino !== written.ino || verifiedPayload.toString("utf8") !== `${diagnostic}\n`) throw new Error("diagnostic verification failed");
  closeSync(descriptor);
  descriptor = -1;
  const directoryDescriptor = openSync(directory, constants.O_RDONLY);
  try {
    fsyncSync(directoryDescriptor);
  } finally {
    closeSync(directoryDescriptor);
  }
} catch {
  if (descriptor !== -1) closeSync(descriptor);
  if (temporary) {
    try { unlinkSync(temporary); } catch {}
  }
  process.exitCode = 1;
}
NODE
}

write_restore_diagnostic() {
  with_restore_diagnostic_lock write_restore_diagnostic_locked "$1"
}

clear_restore_diagnostic_locked() {
  RESTORE_DIAGNOSTIC_FILE="$RESTORE_DIAGNOSTIC_FILE" RESTORE_DIAGNOSTIC_PARENT_DEVICE="${RESTORE_DIAGNOSTIC_PARENT_DEVICE:-}" RESTORE_DIAGNOSTIC_PARENT_INODE="${RESTORE_DIAGNOSTIC_PARENT_INODE:-}" run_diagnostic_cleanup_command node --input-type=module <<'NODE'
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, unlinkSync } from "node:fs";
import { dirname } from "node:path";

const target = process.env.RESTORE_DIAGNOSTIC_FILE ?? "";
try {
  if (!target) throw new Error("missing diagnostic target");
  const directory = dirname(target);
  const directoryStat = lstatSync(directory);
  if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() || directoryStat.uid !== process.getuid() || (directoryStat.mode & 0o777) !== 0o700 || ((process.env.RESTORE_DIAGNOSTIC_PARENT_DEVICE || process.env.RESTORE_DIAGNOSTIC_PARENT_INODE) && (`${directoryStat.dev}` !== process.env.RESTORE_DIAGNOSTIC_PARENT_DEVICE || `${directoryStat.ino}` !== process.env.RESTORE_DIAGNOSTIC_PARENT_INODE))) throw new Error("unsafe diagnostic parent");
  try {
    const descriptor = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW);
    const diagnostic = fstatSync(descriptor);
    const diagnosticPath = lstatSync(target);
    if (!diagnostic.isFile() || diagnostic.uid !== process.getuid() || diagnostic.nlink !== 1 || (diagnostic.mode & 0o777) !== 0o600 || diagnosticPath.isSymbolicLink() || diagnostic.dev !== diagnosticPath.dev || diagnostic.ino !== diagnosticPath.ino) throw new Error("unsafe diagnostic target");
    closeSync(descriptor);
    unlinkSync(target);
    try { lstatSync(target); throw new Error("diagnostic target reappeared"); } catch (error) { if (error?.code !== "ENOENT") throw error; }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const directoryDescriptor = openSync(directory, "r");
  try {
    fsyncSync(directoryDescriptor);
  } finally {
    closeSync(directoryDescriptor);
  }
} catch {
  process.exitCode = 1;
}
NODE
}

clear_restore_diagnostic() {
  with_restore_diagnostic_lock clear_restore_diagnostic_locked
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

run_instance_compose() {
  run_cleanup_command env -u COMPOSE_PROJECT_NAME docker compose --project-name "$INSTANCE_PROJECT_NAME" \
    --env-file "$ENV_FILE" -f "${DEPLOY_DIR}/compose.yaml" "$@"
}

assert_instance_api_container() {
  local result container_id metadata
  local -a container_ids

  result="$(run_cleanup_command docker ps -q --no-trunc \
    --filter "label=com.docker.compose.project=$INSTANCE_PROJECT_NAME" \
    --filter "label=com.docker.compose.service=admincore-api")" || return 1
  container_ids=()
  [ -z "$result" ] || mapfile -t container_ids <<< "$result"
  [ "${#container_ids[@]}" -eq 1 ] || return 1
  container_id="${container_ids[0]}"
  [[ "$container_id" =~ ^[a-f0-9]{64}$ ]] || return 1
  metadata="$(run_cleanup_command docker inspect --format '{{.Id}}|{{.Image}}|{{.State.Running}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}' "$container_id")" || return 1
  [ "$metadata" = "${container_id}|${RESTORE_DRILL_API_IMAGE_ID}|true|healthy|${INSTANCE_PROJECT_NAME}|admincore-api" ] || return 1
  printf '%s' "$container_id"
}

report_restore_drill() {
  local status="$1" cleanup_result="$2" duration payload container_id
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
  container_id="$(assert_instance_api_container)" || return 1
  printf '%s' "$payload" | run_cleanup_command docker exec -i "$container_id" node --input-type=module -e '
let payload = "";
for await (const chunk of process.stdin) payload += chunk;
const auditTimeoutMs = 15_000;
const response = await fetch(`http://127.0.0.1:${process.env.API_PORT ?? "8787"}/api/backups/drills/report`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-restore-drill-token": process.env.RESTORE_DRILL_REPORT_TOKEN ?? "" },
  body: payload,
  signal: AbortSignal.timeout(auditTimeoutMs),
});
if (response.status !== 200 || !response.body) process.exit(1);
const decoder = new TextDecoder("utf-8", { fatal: true });
let responseBytes = 0;
let responseBody = "";
try {
  for await (const chunk of response.body) {
    if (!(chunk instanceof Uint8Array)) process.exit(1);
    responseBytes += chunk.byteLength;
    if (responseBytes > 1024) process.exit(1);
    responseBody += decoder.decode(chunk, { stream: true });
  }
  responseBody += decoder.decode();
} catch {
  process.exit(1);
}
if (responseBody !== "{\"success\":true}") process.exit(1);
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
}

remove_reconciled_audit_outbox() {
  local file="$1" run_id
  run_id="${file##*/pending-audit-}"
  run_id="${run_id%.json}"
  read_audit_outbox "$file" "$run_id" || return 1
  RUN_ID="$run_id"
  AUDIT_OUTBOX_FILE="$file"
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
  cleanup_archive_crypto_probe_volume || cleanup_code=1
  [ -z "$STATIC_COMPOSE_ENV_FILE" ] || run_cleanup_command rm -f -- "$STATIC_COMPOSE_ENV_FILE" || cleanup_code=1
  [ -z "$STATIC_COMPOSE_ENV_FILE" ] || [ ! -e "$STATIC_COMPOSE_ENV_FILE" ] || cleanup_code=1
  STATIC_COMPOSE_ENV_FILE=""
  ( remove_current_run_resources ) || cleanup_code=1
  ( assert_current_run_removed ) || cleanup_code=1
  ( assert_no_instance_resources ) || cleanup_code=1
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
    if [ "$cleanup_result" = success ] && assert_no_instance_resources && report_restore_drill "$terminal_status" "$cleanup_result"; then
      TERMINAL_REPORT_SENT=true
      drill_health_set drill_audit_last_result success || terminal_exit=1
    else
      drill_health_set drill_audit_last_result failed || true
      terminal_exit=1
    fi
    if ! { [ "$cleanup_result" = success ] && [ "$TERMINAL_REPORT_SENT" = true ] && assert_no_instance_resources && remove_audit_outbox; }; then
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

prepare_restore_drill_state_dirs
assert_legacy_audit_outbox_is_empty
prepare_scratch_tmp_dir
prepare_restore_drill_work_parent

exec {LOCK_FD}>"${SCRATCH_TMP_DIR}/restore-drill.lock"
flock -n "$LOCK_FD" || die 'Restore drill już działa dla tej instancji'

if [ "$1" = "--recover-scratch" ]; then
  local_recovery_outbox_files=()
  reconciled_outbox=false
  recovered_health_started_at=-1
  recovered_health_run_id=""
  recovered_health_stage=""
  recovered_health_cleanup_result=""
  recovered_health_terminal_status=""
  recovered_health_outbox_file=""
  shopt -s nullglob
  local_recovery_outbox_files=("$AUDIT_OUTBOX_DIR"/pending-audit-*.json)
  shopt -u nullglob
  recovery_has_pending_outbox=false
  [ "${#local_recovery_outbox_files[@]}" -eq 0 ] || recovery_has_pending_outbox=true
  if [ "$recovery_has_pending_outbox" = true ]; then
    ADMINCORE_API_IMAGE="$(resolve_trusted_config_value "ADMINCORE_API_IMAGE" "admincore-api:local")"
    RESTORE_DRILL_API_IMAGE_ID="$(resolve_local_image_id "$ADMINCORE_API_IMAGE")"
  fi
  recovery_failed() {
    if [ "$recovery_has_pending_outbox" = true ]; then
      drill_health_set drill_audit_last_result failed || true
    fi
    drill_health_set drill_last_result failed || true
    exit 1
  }
  if has_instance_orphans; then
    :
  else
    orphan_status=$?
    if [ "$orphan_status" -eq 1 ]; then
      assert_expected_prefix_resources_are_verified || recovery_failed
      exit 0
    fi
    recovery_failed
  fi
  remove_verified_instance_resources || recovery_failed
  assert_no_instance_resources || recovery_failed
  for outbox_file in "${local_recovery_outbox_files[@]}"; do
    reconcile_audit_outbox "$outbox_file" || recovery_failed
    reconciled_outbox=true
    if [ "$STARTED_AT_MS" -gt "$recovered_health_started_at" ] || { [ "$STARTED_AT_MS" -eq "$recovered_health_started_at" ] && [[ "$RUN_ID" > "$recovered_health_run_id" ]]; }; then
      recovered_health_started_at="$STARTED_AT_MS"
      recovered_health_run_id="$RUN_ID"
      recovered_health_stage="$CURRENT_STAGE"
      recovered_health_cleanup_result="$OUTBOX_CLEANUP_RESULT"
      recovered_health_terminal_status="$DESIRED_TERMINAL_STATUS"
      recovered_health_outbox_file="$outbox_file"
    fi
  done
  if [ "$reconciled_outbox" = true ]; then
    drill_health_set drill_cleanup_last_result "$recovered_health_cleanup_result" || recovery_failed
    drill_health_set drill_last_run_id "$recovered_health_run_id" || recovery_failed
    drill_health_set drill_last_stage "$recovered_health_stage" || recovery_failed
    drill_health_set drill_last_attempt_at "$((10#$recovered_health_started_at / 1000))" || recovery_failed
    if [ "$recovered_health_terminal_status" = succeeded ]; then
      drill_health_set drill_success_at "$(date +%s)" || recovery_failed
      drill_health_set drill_last_result success || recovery_failed
    else
      drill_health_set drill_last_result failed || recovery_failed
    fi
    drill_health_set drill_audit_last_result success || recovery_failed
    for outbox_file in "${local_recovery_outbox_files[@]}"; do
      [ "$outbox_file" = "$recovered_health_outbox_file" ] && continue
      remove_reconciled_audit_outbox "$outbox_file" || recovery_failed
    done
    remove_reconciled_audit_outbox "$recovered_health_outbox_file" || recovery_failed
  fi
  exit 0
fi

assert_no_instance_orphans
RESTORE_DRILL_ENABLED="$(resolve_config_value "RESTORE_DRILL_ENABLED" "false")"
RESTORE_DRILL_ONCE="$(resolve_config_value "RESTORE_DRILL_ONCE" "false")"
[ "$RESTORE_DRILL_ENABLED" = "true" ] || die 'RESTORE_DRILL_ENABLED must equal true'
[ "$RESTORE_DRILL_ONCE" = "true" ] || die 'RESTORE_DRILL_ONCE must equal true'
resolve_restore_drill_static_inputs
verify_restore_drill_bundle
assert_restore_drill_memory_capacity
RESTORE_DRILL_API_IMAGE_ID="$(resolve_local_image_id "$ADMINCORE_API_IMAGE")"
RESTORE_DRILL_POSTGRES_IMAGE_ID="$(resolve_local_image_id "$RESTORE_DRILL_POSTGRES_SOURCE_IMAGE")"
assert_restore_drill_disk_space

RUN_ID="$(openssl rand -hex 16)"
RUN_PROJECT="${INSTANCE_PROJECT_NAME}_restore_drill_${RUN_ID}"
trap finish_restore_drill EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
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

# Scratch work files and all Docker Compose operations begin only after started is durable.
prepare_run_work_dir
prepare_static_compose_env
export_static_compose_guard_inputs
assert_resolved_compose_config
clear_static_compose_guard_inputs
# Fetcher credentials and all resource-creating Docker operations begin only after started is durable.
resolve_restore_drill_startup_inputs
# Keep probe identity in this shell so the EXIT trap can verify and remove it on failure.
assert_admincore_archive_crypto_cli "$RESTORE_DRILL_API_IMAGE_ID"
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
# `create` cannot suppress dependencies in Compose v5; these retained one-off containers validate labels safely.
run_restore_drill_compose run --no-deps --pull never -T --name "${RUN_PROJECT}-restore-drill-fetcher-preflight" --entrypoint /bin/true restore-drill-fetcher
run_restore_drill_compose run --no-deps --pull never -T --name "${RUN_PROJECT}-restore-drill-runner-preflight" --entrypoint /bin/true restore-drill-runner
remove_api_preflight_containers
run_restore_drill_compose up -d --wait --wait-timeout 120 restore-drill-db restore-drill-runner
assert_scratch_db_container
assert_scratch_runner_container
# This constrained runner path validates and prepares the isolated target before fetcher gains S3 access.
run_restore_drill_compose exec -T restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --check-db
prepare_output=""
if ! prepare_output="$(run_restore_drill_compose exec -T restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --prepare-db)"; then
  if is_safe_prepare_failure_output "$prepare_output"; then
    printf '%s\n' "$prepare_output"
  fi
  die 'Nie można przygotować docelowej bazy restore drillu'
fi
[ "$prepare_output" = "stage=prepare result=success" ] || die 'Nieprawidłowy wynik przygotowania bazy restore drillu'
CURRENT_STAGE=preflight
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu po przygotowaniu bazy'
CURRENT_STAGE=fetch
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu'
run_restore_drill_compose run --rm --no-deps restore-drill-fetcher
backup_id_hash_candidate=""
if ! backup_id_hash_candidate="$(run_restore_drill_compose exec -T restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --backup-id-hash)"; then
  if is_safe_payload_failure_output "$backup_id_hash_candidate"; then
    CURRENT_STAGE=restore
    write_restore_diagnostic 'pg_restore_exit=unknown sqlstate=unknown toc_id=unknown toc_kind=UNKNOWN error_class=unknown missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown' || die 'Nie można utrwalić diagnozy restore drillu'
  fi
  die 'Nie można odczytać hasha backupu restore drillu'
fi
[[ "$backup_id_hash_candidate" =~ ^[a-f0-9]{64}$ ]] || die 'Nieprawidłowy hash backupu restore drillu'
BACKUP_ID_HASH="$backup_id_hash_candidate"
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu'
CURRENT_STAGE=restore
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu'
restore_output=""
if restore_output="$(run_restore_drill_compose exec -T restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --restore)"; then
  if ! is_expected_restore_success_output "$restore_output"; then
    write_restore_diagnostic 'pg_restore_exit=unknown sqlstate=unknown toc_id=unknown toc_kind=UNKNOWN error_class=unknown missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown' || die 'Nieprawidłowy wynik restore drillu'
    printf '%s\n' 'stage=restore result=failed code=runner_output_rejected'
    die 'Nieprawidłowy wynik restore drillu'
  fi
  CURRENT_STAGE=verify
  write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu przed weryfikacją'
  printf '%s\n' "$restore_output"
  verify_output=""
  if verify_output="$(run_restore_drill_compose exec -T restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --verify)"; then
    if [ "$verify_output" != "stage=verify result=success" ]; then
      write_restore_diagnostic 'stage=verify result=failed code=verification_failed detail=unknown line=unknown' || die 'Nie można utrwalić diagnozy verify restore drillu'
      die 'Nieprawidłowy wynik verify restore drillu'
    fi
    clear_restore_diagnostic || die 'Nie można usunąć poprzedniej diagnozy restore drillu'
    printf '%s\n' "$verify_output"
  else
    if ! parse_verify_failure_output "$verify_output"; then
      RESTORE_DIAGNOSTIC_LINE='stage=verify result=failed code=verification_failed detail=unknown line=unknown'
    fi
    write_restore_diagnostic "$RESTORE_DIAGNOSTIC_LINE" || die 'Nie można utrwalić diagnozy verify restore drillu'
    if is_safe_verify_diagnostic_line "$verify_output"; then
      printf '%s\n' "$verify_output"
    fi
    exit 1
  fi
else
  restore_output_is_safe=false
  if parse_restore_failure_output "$restore_output" || parse_bootstrap_failure_output "$restore_output" || parse_toc_failure_output "$restore_output" || parse_technical_acl_failure_output "$restore_output"; then
    CURRENT_STAGE=restore
    restore_output_is_safe=true
  else
    CURRENT_STAGE=restore
    RESTORE_DIAGNOSTIC_LINE='pg_restore_exit=unknown sqlstate=unknown toc_id=unknown toc_kind=UNKNOWN error_class=unknown missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown'
  fi
  write_restore_diagnostic "$RESTORE_DIAGNOSTIC_LINE" || die 'Nie można utrwalić diagnozy restore drillu'
  if [ "$restore_output_is_safe" = true ]; then
    printf '%s\n' "$restore_output"
  else
    printf '%s\n' 'stage=restore result=failed code=runner_output_rejected'
  fi
  exit 1
fi
