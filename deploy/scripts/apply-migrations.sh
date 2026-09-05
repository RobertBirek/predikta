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

sync_service_role_vault_secret() {
  if [ -z "${SERVICE_ROLE_KEY:-}" ]; then
    printf 'Brak SERVICE_ROLE_KEY w %s - pomijam sync do Vault.\n' "${ENV_FILE}" >&2
    return
  fi

  [[ "${SERVICE_ROLE_KEY}" =~ ^[A-Za-z0-9._-]+$ ]] || {
    printf 'SERVICE_ROLE_KEY ma nieprawidlowy format.\n' >&2
    exit 1
  }

  {
    printf "\\set service_role_key '%s'\n" "${SERVICE_ROLE_KEY}"
    cat <<'SQL'
SELECT set_config('app.service_role_key', :'service_role_key', false) AS service_role_setting \gset

DO $$
DECLARE
  _existing_id uuid;
  _service_role_key text := current_setting('app.service_role_key');
BEGIN
  SELECT id INTO _existing_id
  FROM vault.secrets
  WHERE name = 'service_role_key'
  LIMIT 1;

  IF _existing_id IS NOT NULL THEN
    BEGIN
      PERFORM vault.update_secret(_existing_id, _service_role_key);
    EXCEPTION
      WHEN OTHERS THEN
        DELETE FROM vault.secrets WHERE id = _existing_id;
        PERFORM vault.create_secret(
          _service_role_key,
          'service_role_key',
          'Supabase service role JWT for internal cron jobs'
        );
    END;
  ELSE
    PERFORM vault.create_secret(
      _service_role_key,
      'service_role_key',
      'Supabase service role JWT for internal cron jobs'
    );
  END IF;
END $$;
SQL
  } | "${COMPOSE_CMD[@]}" exec -T db psql -U postgres -d "${POSTGRES_DB:-postgres}" -v ON_ERROR_STOP=1
}

if [ ! -f "${ENV_FILE}" ]; then
  printf 'Brak %s\n' "${ENV_FILE}" >&2
  exit 1
fi

set -a
. "${ENV_FILE}"
set +a

COMPOSE_CMD=(docker compose --env-file "${ENV_FILE}" -f "${DEPLOY_DIR}/compose.yaml")
if [ -f "${DEPLOY_DIR}/compose.override.yaml" ]; then
  COMPOSE_CMD+=(-f "${DEPLOY_DIR}/compose.override.yaml")
fi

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

sync_service_role_vault_secret

printf 'Migracje zakończone pomyślnie.\n'
