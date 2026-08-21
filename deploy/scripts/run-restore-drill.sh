#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"
COMPOSE_PROJECT_NAME="predikta_restore_drill"

if [ "${1:-}" != "--confirm-scratch" ] || [ "$#" -ne 1 ]; then
  printf '%s\n' 'usage: run-restore-drill.sh --confirm-scratch' >&2
  exit 2
fi

command -v docker >/dev/null 2>&1 || {
  printf '%s\n' 'Brak wymaganej komendy: docker' >&2
  exit 1
}
[ -f "$ENV_FILE" ] || {
  printf 'Brak pliku środowiska: %s\n' "$ENV_FILE" >&2
  exit 1
}

COMPOSE_CMD=(
  docker compose --project-name "$COMPOSE_PROJECT_NAME" --env-file "$ENV_FILE"
  -f "${DEPLOY_DIR}/compose.yaml" -f "${DEPLOY_DIR}/compose.restore-drill.yaml"
)

cleanup() {
  local exit_code="$?"
  trap - EXIT INT TERM
  set +e
  COMPOSE_PROFILES=restore-drill "${COMPOSE_CMD[@]}" down -v --remove-orphans
  local cleanup_code=$?
  if [ "$exit_code" -ne 0 ]; then
    exit "$exit_code"
  fi
  exit "$cleanup_code"
}
trap cleanup EXIT INT TERM

COMPOSE_PROFILES=restore-drill "${COMPOSE_CMD[@]}" up -d --wait --wait-timeout 120 restore-drill-db
COMPOSE_PROFILES=restore-drill "${COMPOSE_CMD[@]}" run --rm --no-deps restore-drill-monthly
