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

set -a
. "${ENV_FILE}"
set +a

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
printf 'Backup utworzony: %s\n' "${ARCHIVE_PATH}"
