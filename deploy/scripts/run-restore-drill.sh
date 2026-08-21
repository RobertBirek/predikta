#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"
RUN_ENV_FILE=""
RUN_ID=""

usage() {
  printf '%s\n' 'usage: run-restore-drill.sh --confirm-scratch' >&2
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

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Brak wymaganej komendy: $1"
}

assert_no_run_resources() {
  local resource
  for resource in \
    "$(docker ps -aq --filter "label=com.predikta.restore-drill.run=$RUN_ID")" \
    "$(docker volume ls -q --filter "label=com.predikta.restore-drill.run=$RUN_ID")" \
    "$(docker network ls -q --filter "label=com.predikta.restore-drill.run=$RUN_ID")"; do
    [ -z "$resource" ] || die 'Znaleziono istniejące zasoby bieżącego restore drillu'
  done
}

cleanup_labeled_resources() {
  local id cleanup_failed=false
  while IFS= read -r id; do
    [ -z "$id" ] || docker rm -f "$id" >/dev/null 2>&1 || cleanup_failed=true
  done < <(docker ps -aq --filter "label=com.predikta.restore-drill.run=$RUN_ID")
  while IFS= read -r id; do
    [ -z "$id" ] || docker volume rm -f "$id" >/dev/null 2>&1 || cleanup_failed=true
  done < <(docker volume ls -q --filter "label=com.predikta.restore-drill.run=$RUN_ID")
  while IFS= read -r id; do
    [ -z "$id" ] || docker network rm "$id" >/dev/null 2>&1 || cleanup_failed=true
  done < <(docker network ls -q --filter "label=com.predikta.restore-drill.run=$RUN_ID")
  [ "$cleanup_failed" = false ]
}

cleanup() {
  local exit_code="$?" cleanup_code=0
  trap - EXIT INT TERM
  set +e
  cleanup_labeled_resources || cleanup_code=$?
  [ -z "$RUN_ENV_FILE" ] || rm -f -- "$RUN_ENV_FILE"
  if [ "$exit_code" -ne 0 ]; then
    exit "$exit_code"
  fi
  exit "$cleanup_code"
}

if [ "${1:-}" != "--confirm-scratch" ] || [ "$#" -ne 1 ]; then
  usage
  exit 2
fi

[ -f "$ENV_FILE" ] || die "Brak pliku środowiska: $ENV_FILE"
require_cmd docker
require_cmd flock
require_cmd openssl

INSTANCE_PROJECT_NAME="$(read_env_value "COMPOSE_PROJECT_NAME")" || die 'Brak lub duplikat COMPOSE_PROJECT_NAME w deploy/.env'
case "$INSTANCE_PROJECT_NAME" in
  [a-z0-9]* ) ;;
  * ) die 'COMPOSE_PROJECT_NAME musi zaczynać się od małej litery lub cyfry' ;;
esac
[[ "$INSTANCE_PROJECT_NAME" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || die 'COMPOSE_PROJECT_NAME zawiera niedozwolone znaki'
[ "${#INSTANCE_PROJECT_NAME}" -le 39 ] || die 'COMPOSE_PROJECT_NAME jest zbyt długi dla sieci restore drillu'

[ "$(read_env_value "RESTORE_DRILL_ENABLED")" = "true" ] || die 'RESTORE_DRILL_ENABLED must equal true'
RESTORE_DRILL_REPORT_TOKEN="$(read_env_value "RESTORE_DRILL_REPORT_TOKEN")" || die 'Brak RESTORE_DRILL_REPORT_TOKEN w deploy/.env'
[ -n "$RESTORE_DRILL_REPORT_TOKEN" ] || die 'Brak RESTORE_DRILL_REPORT_TOKEN w deploy/.env'

exec {LOCK_FD}>"${TMPDIR:-/tmp}/predikta-restore-drill-${INSTANCE_PROJECT_NAME}.lock"
flock -n "$LOCK_FD" || die 'Restore drill już działa dla tej instancji'

RUN_ID="$(openssl rand -hex 16)"
RUN_PROJECT="${INSTANCE_PROJECT_NAME}_restore_drill_${RUN_ID}"
AUDIT_NETWORK="${INSTANCE_PROJECT_NAME}_restore_drill_audit"

assert_no_run_resources
docker network inspect "$AUDIT_NETWORK" >/dev/null 2>&1 || die 'Brak prywatnej sieci audytowej restore drillu'

mapfile -t API_CONTAINERS < <(docker ps -q --filter "label=com.docker.compose.project=$INSTANCE_PROJECT_NAME" --filter "label=com.docker.compose.service=admincore-api")
[ "${#API_CONTAINERS[@]}" -eq 1 ] || die 'Wymagany jest dokładnie jeden uruchomiony kontener admincore-api'
API_CONTAINER="${API_CONTAINERS[0]}"
[ "$(docker inspect --format '{{.State.Health.Status}}' "$API_CONTAINER")" = "healthy" ] || die 'Kontener admincore-api nie jest zdrowy'
docker inspect --format "{{with index .NetworkSettings.Networks \"$AUDIT_NETWORK\"}}{{range .Aliases}}{{println .}}{{end}}{{end}}" "$API_CONTAINER" | grep -Fxq 'restore-drill-api' || die 'admincore-api nie ma aliasu restore-drill-api w sieci audytowej'

docker run --rm --network "$AUDIT_NETWORK" --cap-drop ALL --security-opt no-new-privileges:true --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m --pids-limit 32 --memory 64m --cpus 0.25 \
  curlimages/curl:8.12.1 --fail --silent --show-error --max-time 10 http://restore-drill-api:8787/api/health >/dev/null || die 'Endpoint zdrowia admincore-api jest niedostępny w sieci audytowej'

trap cleanup EXIT INT TERM
umask 077
RUN_ENV_FILE="$(mktemp "${TMPDIR:-/tmp}/predikta-restore-drill.XXXXXX.env")"
chmod 600 "$RUN_ENV_FILE"
SCRATCH_PASSWORD="$(openssl rand -hex 32)"
SCRATCH_JWT_SECRET="$(openssl rand -hex 32)"
printf '%s\n' \
  "RESTORE_DRILL_RUN_ID=$RUN_ID" \
  "RESTORE_DRILL_AUDIT_NETWORK=$AUDIT_NETWORK" \
  "RESTORE_DRILL_SCRATCH_PASSWORD=$SCRATCH_PASSWORD" \
  "RESTORE_DRILL_SCRATCH_JWT_SECRET=$SCRATCH_JWT_SECRET" > "$RUN_ENV_FILE"
unset RESTORE_DRILL_REPORT_TOKEN SCRATCH_PASSWORD SCRATCH_JWT_SECRET

COMPOSE_CMD=(
  docker compose --project-name "$RUN_PROJECT" --env-file "$ENV_FILE" --env-file "$RUN_ENV_FILE"
  -f "${DEPLOY_DIR}/compose.restore-drill.yaml"
)

"${COMPOSE_CMD[@]}" up -d --wait --wait-timeout 120 restore-drill-db
"${COMPOSE_CMD[@]}" run --rm --no-deps restore-drill-monthly
