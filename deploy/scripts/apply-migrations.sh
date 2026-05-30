#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${DEPLOY_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"
MIGRATIONS_DIR="${REPO_ROOT}/supabase/migrations"

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    printf 'Brak wymaganej komendy: %s\n' "$1" >&2
    exit 1
  }
}

require_cmd docker
require_cmd sort

if [ ! -f "${ENV_FILE}" ]; then
  printf 'Brak %s\n' "${ENV_FILE}" >&2
  exit 1
fi

set -a
. "${ENV_FILE}"
set +a

COMPOSE_CMD=(docker compose --env-file "${ENV_FILE}" -f "${DEPLOY_DIR}/compose.yaml")

"${COMPOSE_CMD[@]}" exec -T db psql -U postgres -d "${POSTGRES_DB:-postgres}" -v ON_ERROR_STOP=1 <<'SQL'
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text PRIMARY KEY,
  inserted_at timestamptz NOT NULL DEFAULT now()
);
SQL

mapfile -t migration_files < <(printf '%s\n' "${MIGRATIONS_DIR}"/*.sql | sort)

for migration_file in "${migration_files[@]}"; do
  version="$(basename "${migration_file}" .sql)"
  applied="$(${COMPOSE_CMD[@]} exec -T db psql -U postgres -d "${POSTGRES_DB:-postgres}" -tA -c "SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='${version}' LIMIT 1;")"
  if [ "${applied}" = "1" ]; then
    continue
  fi

  printf 'Applying migration: %s\n' "${version}"
  "${COMPOSE_CMD[@]}" exec -T db psql -U postgres -d "${POSTGRES_DB:-postgres}" -v ON_ERROR_STOP=1 < "${migration_file}"
  "${COMPOSE_CMD[@]}" exec -T db psql -U postgres -d "${POSTGRES_DB:-postgres}" -v ON_ERROR_STOP=1 -c "INSERT INTO supabase_migrations.schema_migrations (version) VALUES ('${version}') ON CONFLICT DO NOTHING;"
done

printf 'Migracje zakończone pomyślnie.\n'
