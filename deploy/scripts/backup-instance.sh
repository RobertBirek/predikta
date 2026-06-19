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
require_cmd date
require_cmd tar
require_cmd mkdir
require_cmd openssl
require_cmd sha256sum
require_cmd sort
require_cmd find
require_cmd xxd

set -a
. "${ENV_FILE}"
set +a

BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-${BACKUP_SIGNING_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"

DATA_ROOT_PATH="${DEPLOY_DIR}/${DATA_ROOT#./}"
BACKUP_ROOT="${DATA_ROOT_PATH}/backups/ops"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORK_DIR="${BACKUP_ROOT}/${PROJECT_SLUG:-admincore}-${STAMP}"
ARCHIVE_PATH="${WORK_DIR}.tar.gz"
COMPOSE_CMD=(docker compose --env-file "${ENV_FILE}" -f "${DEPLOY_DIR}/compose.yaml")

mkdir -p "${WORK_DIR}" "${BACKUP_ROOT}"

printf 'Tworzenie logical dump PostgreSQL...\n'
"${COMPOSE_CMD[@]}" exec -T db sh -lc "PGPASSWORD='${POSTGRES_PASSWORD}' pg_dumpall -U postgres --roles-only" > "${WORK_DIR}/roles.sql"
"${COMPOSE_CMD[@]}" exec -T db sh -lc "PGPASSWORD='${POSTGRES_PASSWORD}' pg_dump -U postgres -d '${POSTGRES_DB:-postgres}' --schema-only" > "${WORK_DIR}/schema.sql"
"${COMPOSE_CMD[@]}" exec -T db sh -lc "PGPASSWORD='${POSTGRES_PASSWORD}' pg_dump -U postgres -d '${POSTGRES_DB:-postgres}' --data-only" > "${WORK_DIR}/data.sql"

if [ -d "${DATA_ROOT_PATH}/runtime-config" ]; then
  cp -a "${DATA_ROOT_PATH}/runtime-config" "${WORK_DIR}/runtime-config"
fi

if [ -d "${DATA_ROOT_PATH}/runtime" ]; then
  cp -a "${DATA_ROOT_PATH}/runtime" "${WORK_DIR}/runtime"
fi

if [ -d "${DATA_ROOT_PATH}/storage" ]; then
  tar -czf "${WORK_DIR}/storage.tar.gz" -C "${DATA_ROOT_PATH}/storage" .
fi

if [ -f "${DATA_ROOT_PATH}/pgsodium/pgsodium_root.key" ]; then
  mkdir -p "${WORK_DIR}/pgsodium"
  cp -a "${DATA_ROOT_PATH}/pgsodium/pgsodium_root.key" "${WORK_DIR}/pgsodium/pgsodium_root.key"
fi

cat > "${WORK_DIR}/manifest.json" <<EOF
{
  "project_slug": "${PROJECT_SLUG:-admincore}",
  "created_at": "${STAMP}",
  "app_version": "${VITE_APP_VERSION:-unknown}",
  "compose_project_name": "${COMPOSE_PROJECT_NAME:-admincore}",
  "includes": ["roles.sql", "schema.sql", "data.sql", "runtime-config", "runtime", "storage.tar.gz", "pgsodium/pgsodium_root.key"]
}
EOF

tar -czf "${ARCHIVE_PATH}" -C "${BACKUP_ROOT}" "$(basename "${WORK_DIR}")"

BACKUP_SIGNING_KEY="${BACKUP_SIGNING_KEY:-${BACKUP_ENCRYPTION_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"
(
  cd "${WORK_DIR}"
  find . -type f ! -name checksums.json ! -name signature.json -exec sha256sum {} \; | sort -k2 > checksums.json
)
printf 'Sumy kontrolne SHA-256 wygenerowane.\n'

if [ -n "${BACKUP_SIGNING_KEY}" ]; then
  SIGNING_KEY_FILE="$(mktemp)"
  printf '%s' "${BACKUP_SIGNING_KEY}" > "${SIGNING_KEY_FILE}"
  chmod 600 "${SIGNING_KEY_FILE}"
  openssl dgst -sha256 -mac HMAC -macopt "hexkey:$(xxd -p -c 256 "${SIGNING_KEY_FILE}" | tr -d '\n')" -binary "${WORK_DIR}/checksums.json" | xxd -p -c 256 | tr -d '\n' > "${WORK_DIR}/signature.json"
  rm -f "${SIGNING_KEY_FILE}"
  printf 'Podpisano archiwum backupu (HMAC-SHA256).\n'
fi

rm -f "${ARCHIVE_PATH}"
tar -czf "${ARCHIVE_PATH}" -C "${BACKUP_ROOT}" "$(basename "${WORK_DIR}")"

if [ -n "${BACKUP_ENCRYPTION_KEY}" ]; then
  ENCRYPTED_ARCHIVE_PATH="${ARCHIVE_PATH}.enc"
  cleanup_encryption_artifacts() {
    rm -f "${ARCHIVE_PATH}" "${ENCRYPTED_ARCHIVE_PATH}"
  }
  trap cleanup_encryption_artifacts ERR
  BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY}" openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt \
    -pass env:BACKUP_ENCRYPTION_KEY \
    -in "${ARCHIVE_PATH}" \
    -out "${ENCRYPTED_ARCHIVE_PATH}"
  mv "${ENCRYPTED_ARCHIVE_PATH}" "${ARCHIVE_PATH}"
  trap - ERR
fi

printf 'Backup utworzony: %s\n' "${ARCHIVE_PATH}"
