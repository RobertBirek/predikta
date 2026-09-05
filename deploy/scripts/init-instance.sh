#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_EXAMPLE="${DEPLOY_DIR}/.env.example"
ENV_FILE="${DEPLOY_DIR}/.env"
DATA_ROOT_DEFAULT="${DEPLOY_DIR}/volumes"

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    printf 'Brak wymaganej komendy: %s\n' "$1" >&2
    exit 1
  }
}

require_cmd docker
require_cmd mkdir
require_cmd cp
require_cmd chown
require_cmd chmod

if [ ! -f "${ENV_FILE}" ]; then
  cp "${ENV_EXAMPLE}" "${ENV_FILE}"
  printf 'Utworzono %s z .env.example\n' "${ENV_FILE}"
fi

DATA_ROOT="${DATA_ROOT_DEFAULT}"
if grep -q '^DATA_ROOT=' "${ENV_FILE}"; then
  DATA_ROOT_RAW="$(grep '^DATA_ROOT=' "${ENV_FILE}" | tail -n 1 | cut -d '=' -f 2-)"
  if [ -n "${DATA_ROOT_RAW}" ]; then
    DATA_ROOT="${DEPLOY_DIR}/${DATA_ROOT_RAW#./}"
  fi
fi

mkdir -p \
  "${DATA_ROOT}/postgres" \
  "${DATA_ROOT}/storage" \
  "${DATA_ROOT}/runtime" \
  "${DATA_ROOT}/runtime-config" \
  "${DATA_ROOT}/backups" \
  "${DATA_ROOT}/logs/api" \
  "${DATA_ROOT}/snippets"

chown 1000:1000 "${DATA_ROOT}/runtime" "${DATA_ROOT}/runtime-config"
chmod 700 "${DATA_ROOT}/runtime" "${DATA_ROOT}/runtime-config"

printf 'Przygotowano katalogi danych w %s\n' "${DATA_ROOT}"
printf 'Następne kroki:\n'
printf '1. Zweryfikuj %s\n' "${ENV_FILE}"
printf '2. Uruchom ./scripts/generate-secrets.sh\n'
printf '3. Uruchom docker compose --env-file .env up -d --build\n'

if [ "${1:-}" = "--up" ]; then
  printf 'Skrypt nie uruchamia produkcji bez jawnej komendy operatora. Użyj ręcznie docker compose --env-file .env up -d --build\n' >&2
  exit 1
fi
