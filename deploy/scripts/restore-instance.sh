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

DATA_ROOT_PATH="${DEPLOY_DIR}/${DATA_ROOT#./}"
COMPOSE_CMD=(docker compose --env-file "${ENV_FILE}" -f "${DEPLOY_DIR}/compose.yaml")
TMP_DIR="$(mktemp -d)"

cleanup() {
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

tar -xzf "${ARCHIVE_PATH}" -C "${TMP_DIR}"
RESTORE_DIR="$(find "${TMP_DIR}" -mindepth 1 -maxdepth 1 -type d | head -n 1)"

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
