#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    printf 'Brak wymaganej komendy: %s\n' "$1" >&2
    exit 1
  }
}

require_cmd docker
require_cmd tar
require_cmd mktemp
require_cmd cp
require_cmd chown
require_cmd openssl
require_cmd sha256sum
require_cmd find
require_cmd xxd
require_cmd tr

ARCHIVE_PATH="${1:-}"
CONFIRM_FLAG="${2:-}"

if [ -z "${ARCHIVE_PATH}" ] || [ ! -f "${ARCHIVE_PATH}" ]; then
  printf 'Użycie: %s <ścieżka-do-archiwum> --yes\n' "$0" >&2
  exit 1
fi

if [ "${CONFIRM_FLAG}" != "--yes" ]; then
  printf 'Restore jest operacją destrukcyjną. Dodaj flagę --yes po ręcznej weryfikacji archiwum.\n' >&2
  exit 1
fi

set -a
. "${ENV_FILE}"
set +a

BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-${BACKUP_SIGNING_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"

DATA_ROOT_PATH="${DEPLOY_DIR}/${DATA_ROOT#./}"
COMPOSE_CMD=(docker compose --env-file "${ENV_FILE}" -f "${DEPLOY_DIR}/compose.yaml")
TMP_DIR="$(mktemp -d)"

normalize_runtime_config_permissions() {
  if [ -d "${DATA_ROOT_PATH}/runtime-config" ]; then
    chown -R 1000:1000 "${DATA_ROOT_PATH}/runtime-config"
    find "${DATA_ROOT_PATH}/runtime-config" -type d -exec chmod 700 {} +
    find "${DATA_ROOT_PATH}/runtime-config" -type f -exec chmod 600 {} +
  fi
}

cleanup() {
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

is_encrypted_archive() {
  local magic
  magic="$(dd if="${ARCHIVE_PATH}" bs=8 count=1 2>/dev/null)"
  [ "${magic}" = "Salted__" ]
}

ARCHIVE_TO_EXTRACT="${ARCHIVE_PATH}"
if is_encrypted_archive; then
  if [ -z "${BACKUP_ENCRYPTION_KEY}" ]; then
    printf 'Archiwum jest zaszyfrowane, ale brak BACKUP_ENCRYPTION_KEY/BACKUP_SIGNING_KEY.\n' >&2
    exit 1
  fi
  ARCHIVE_TO_EXTRACT="${TMP_DIR}/backup.tar.gz"
  BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY}" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
    -pass env:BACKUP_ENCRYPTION_KEY \
    -in "${ARCHIVE_PATH}" \
    -out "${ARCHIVE_TO_EXTRACT}"
fi

tar -xzf "${ARCHIVE_TO_EXTRACT}" -C "${TMP_DIR}"
RESTORE_DIR="$(find "${TMP_DIR}" -mindepth 1 -maxdepth 1 -type d | head -n 1)"

BACKUP_SIGNING_KEY="${BACKUP_SIGNING_KEY:-${BACKUP_ENCRYPTION_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"

if [ -f "${RESTORE_DIR}/signature.json" ]; then
  if [ -z "${BACKUP_SIGNING_KEY}" ]; then
    printf 'Archiwum zawiera podpis, ale brak klucza BACKUP_SIGNING_KEY/BACKUP_ENCRYPTION_KEY.\n' >&2
    if [ "${BACKUP_ALLOW_UNSIGNED_RESTORE:-}" != "true" ]; then
      exit 1
    fi
    printf 'Kontynuuję mimo braku klucza weryfikacyjnego (BACKUP_ALLOW_UNSIGNED_RESTORE=true).\n'
  else
    SIGNING_KEY_FILE="$(mktemp)"
    printf '%s' "${BACKUP_SIGNING_KEY}" > "${SIGNING_KEY_FILE}"
    chmod 600 "${SIGNING_KEY_FILE}"
    EXPECTED_SIGN="$(openssl dgst -sha256 -mac HMAC -macopt "hexkey:$(xxd -p -c 256 "${SIGNING_KEY_FILE}" | tr -d '\n')" -binary "${RESTORE_DIR}/checksums.json" | xxd -p -c 256 | tr -d '\n')"
    rm -f "${SIGNING_KEY_FILE}"
    ACTUAL_SIGN="$(tr -d '\n' < "${RESTORE_DIR}/signature.json")"
    if [ "${EXPECTED_SIGN}" != "${ACTUAL_SIGN}" ]; then
      printf 'Weryfikacja podpisu archiwum NIE POWIODŁA SIĘ. Podpis nie jest zgodny.\n' >&2
      if [ "${BACKUP_ALLOW_UNSIGNED_RESTORE:-}" != "true" ]; then
        exit 1
      fi
      printf 'Kontynuuję mimo błędnego podpisu (BACKUP_ALLOW_UNSIGNED_RESTORE=true).\n'
    else
      printf 'Podpis archiwum zweryfikowany poprawnie.\n'
    fi
  fi
elif [ "${BACKUP_ALLOW_UNSIGNED_RESTORE:-}" != "true" ]; then
  printf 'Archiwum nie zawiera podpisu (signature.json). Odrzucono restore.\n' >&2
  printf 'Ustaw BACKUP_ALLOW_UNSIGNED_RESTORE=true w .env, aby wymusic restore bez podpisu.\n' >&2
  exit 1
fi

CHKSUM_OK=0
if [ -f "${RESTORE_DIR}/checksums.json" ]; then
  if (cd "${RESTORE_DIR}" && sha256sum -c checksums.json); then
    CHKSUM_OK=1
  else
    RC=$?
    printf 'Weryfikacja sum kontrolnych (checksums.json) NIE POWIODŁA SIĘ (exit code %d).\n' "${RC}" >&2
    if [ "${BACKUP_ALLOW_UNSIGNED_RESTORE:-}" != "true" ]; then
      exit 1
    fi
    printf 'Kontynuuję mimo błędów sum kontrolnych (BACKUP_ALLOW_UNSIGNED_RESTORE=true).\n'
  fi
  if [ "${CHKSUM_OK}" -eq 1 ]; then
    printf 'Sumy kontrolne SHA-256 zweryfikowane poprawnie.\n'
  fi
fi

for required_file in manifest.json roles.sql schema.sql data.sql; do
  if [ ! -f "${RESTORE_DIR}/${required_file}" ]; then
    printf 'Archiwum nie zawiera %s\n' "${required_file}" >&2
    exit 1
  fi
done

PRE_RESTORE_DIR="${DATA_ROOT_PATH}/backups/pre-restore-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "${PRE_RESTORE_DIR}"

if [ -d "${DATA_ROOT_PATH}/runtime-config" ]; then
  cp -a "${DATA_ROOT_PATH}/runtime-config" "${PRE_RESTORE_DIR}/runtime-config"
fi

if [ -d "${DATA_ROOT_PATH}/runtime" ]; then
  cp -a "${DATA_ROOT_PATH}/runtime" "${PRE_RESTORE_DIR}/runtime"
fi

if [ -d "${DATA_ROOT_PATH}/storage" ]; then
  cp -a "${DATA_ROOT_PATH}/storage" "${PRE_RESTORE_DIR}/storage"
fi

if [ -f "${DATA_ROOT_PATH}/pgsodium/pgsodium_root.key" ]; then
  mkdir -p "${PRE_RESTORE_DIR}/pgsodium"
  cp -a "${DATA_ROOT_PATH}/pgsodium/pgsodium_root.key" "${PRE_RESTORE_DIR}/pgsodium/pgsodium_root.key"
fi

printf 'Przywracanie SQL...\n'
"${COMPOSE_CMD[@]}" exec -T db psql -U postgres -d "${POSTGRES_DB:-postgres}" -v ON_ERROR_STOP=1 < "${RESTORE_DIR}/roles.sql"
"${COMPOSE_CMD[@]}" exec -T db psql -U postgres -d "${POSTGRES_DB:-postgres}" -v ON_ERROR_STOP=1 < "${RESTORE_DIR}/schema.sql"
"${COMPOSE_CMD[@]}" exec -T db psql -U postgres -d "${POSTGRES_DB:-postgres}" -v ON_ERROR_STOP=1 < "${RESTORE_DIR}/data.sql"

if [ -f "${RESTORE_DIR}/storage.tar.gz" ]; then
  mkdir -p "${DATA_ROOT_PATH}/storage"
  rm -rf "${DATA_ROOT_PATH}/storage"/*
  tar -xzf "${RESTORE_DIR}/storage.tar.gz" -C "${DATA_ROOT_PATH}/storage"
fi

if [ -d "${RESTORE_DIR}/runtime-config" ]; then
  rm -rf "${DATA_ROOT_PATH}/runtime-config"
  cp -a "${RESTORE_DIR}/runtime-config" "${DATA_ROOT_PATH}/runtime-config"
fi
normalize_runtime_config_permissions

if [ -d "${RESTORE_DIR}/runtime" ]; then
  rm -rf "${DATA_ROOT_PATH}/runtime"
  cp -a "${RESTORE_DIR}/runtime" "${DATA_ROOT_PATH}/runtime"
fi

if [ -f "${RESTORE_DIR}/pgsodium/pgsodium_root.key" ]; then
  mkdir -p "${DATA_ROOT_PATH}/pgsodium"
  cp -a "${RESTORE_DIR}/pgsodium/pgsodium_root.key" "${DATA_ROOT_PATH}/pgsodium/pgsodium_root.key"
else
  printf 'UWAGA: archiwum nie zawiera pgsodium_root.key; sekrety Vault mogą być nieodszyfrowywalne po restore.\n' >&2
fi

printf 'Restore zakończony. Snapshot sprzed restore: %s\n' "${PRE_RESTORE_DIR}"
