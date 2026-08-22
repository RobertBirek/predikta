#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"
RUN_ENV_FILE=""
RUN_ID=""
SCRATCH_TMP_DIR=""
INSTANCE_PROJECT_NAME=""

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

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Brak wymaganej komendy: $1"
}

assert_admincore_archive_crypto_cli() {
  local image="$1"
  docker image inspect "$image" >/dev/null 2>&1 ||
    die "Brak lokalnego obrazu admincore-api: $image. Zbuduj lub pobierz właściwy obraz przed uruchomieniem restore drillu."
  docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges:true --read-only --user node:node \
    --tmpfs /tmp:rw,noexec,nosuid,size=16m --pids-limit 32 --memory 64m --cpus 0.25 --entrypoint /bin/sh \
    "$image" -ceu 'test -r /app/backup-archive-crypto.js' >/dev/null 2>&1 ||
    die "Obraz admincore-api: $image nie zawiera wymaganego /app/backup-archive-crypto.js. Uruchom: docker compose --env-file deploy/.env -f deploy/compose.yaml build admincore-api; potem uruchom restore drill ponownie."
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

is_valid_run_id() {
  [[ "$1" =~ ^[a-f0-9]{32}$ ]]
}

assert_verified_instance_resources() {
  local id expected_name run_id labels
  while IFS= read -r id; do
    [ -z "$id" ] && continue
    labels="$(docker inspect --format '{{ index .Config.Labels "com.predikta.restore-drill.instance" }}|{{ index .Config.Labels "com.predikta.restore-drill.run" }}|{{ index .Config.Labels "com.docker.compose.project" }}|{{ index .Config.Labels "com.docker.compose.service" }}' "$id")"
    IFS='|' read -r instance run_id project service <<< "$labels"
    is_valid_run_id "$run_id" && [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$project" = "${INSTANCE_PROJECT_NAME}_restore_drill_${run_id}" ] && { [ "$service" = restore-drill-db ] || [ "$service" = restore-drill-monthly ]; } || die 'Odmowa odzyskania niezweryfikowanego kontenera restore drillu'
  done < <(docker ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME")
  while IFS= read -r id; do
    [ -z "$id" ] && continue
    labels="$(docker volume inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}' "$id")"
    IFS='|' read -r name instance run_id <<< "$labels"
    expected_name="restore-drill-postgres-${run_id}"
    is_valid_run_id "$run_id" && [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$name" = "$expected_name" ] || die 'Odmowa odzyskania niezweryfikowanego wolumenu restore drillu'
  done < <(docker volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME")
  while IFS= read -r id; do
    [ -z "$id" ] && continue
    labels="$(docker network inspect --format '{{ .Name }}|{{ index .Labels "com.predikta.restore-drill.instance" }}|{{ index .Labels "com.predikta.restore-drill.run" }}' "$id")"
    IFS='|' read -r name instance run_id <<< "$labels"
    expected_name="restore-drill-scratch-${run_id}"
    is_valid_run_id "$run_id" && [ "$instance" = "$INSTANCE_PROJECT_NAME" ] && [ "$name" = "$expected_name" ] || die 'Odmowa odzyskania niezweryfikowanej sieci restore drillu'
  done < <(docker network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME")
}

has_instance_orphans() {
  local files=("$SCRATCH_TMP_DIR"/run-*.env)
  shopt -s nullglob
  files=("$SCRATCH_TMP_DIR"/run-*.env)
  shopt -u nullglob
  [ "$(docker ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME")" ] ||
    [ "$(docker volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME")" ] ||
    [ "$(docker network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME")" ] ||
    [ "${#files[@]}" -gt 0 ]
}

assert_verified_env_files() {
  local file
  shopt -s nullglob
  for file in "$SCRATCH_TMP_DIR"/run-*.env; do
    [ -f "$file" ] && [ ! -L "$file" ] && [ "$(stat -c '%u' "$file")" = "$(id -u)" ] && [ "$(stat -c '%a' "$file")" = "600" ] || die 'Odmowa usunięcia niezweryfikowanego pliku środowiska restore drillu'
  done
  shopt -u nullglob
}

remove_verified_instance_resources() {
  local id file cleanup_failed=false
  assert_verified_instance_resources
  assert_verified_env_files
  while IFS= read -r id; do
    [ -z "$id" ] || docker rm -f "$id" >/dev/null 2>&1 || cleanup_failed=true
  done < <(docker ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME")
  while IFS= read -r id; do
    [ -z "$id" ] || docker volume rm -f "$id" >/dev/null 2>&1 || cleanup_failed=true
  done < <(docker volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME")
  while IFS= read -r id; do
    [ -z "$id" ] || docker network rm "$id" >/dev/null 2>&1 || cleanup_failed=true
  done < <(docker network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME")
  shopt -s nullglob
  for file in "$SCRATCH_TMP_DIR"/run-*.env; do
    rm -f -- "$file" || cleanup_failed=true
  done
  shopt -u nullglob
  [ "$cleanup_failed" = false ]
}

assert_no_instance_orphans() {
  has_instance_orphans || return 0
  assert_verified_instance_resources
  assert_verified_env_files
  die 'Znaleziono osierocone zasoby restore drillu. Uruchom: ./deploy/scripts/run-restore-drill.sh --recover-scratch'
}

cleanup() {
  local exit_code="$?" cleanup_code=0
  trap - EXIT INT TERM
  set +e
  remove_verified_instance_resources || cleanup_code=$?
  if [ -n "$RUN_ENV_FILE" ] && [ -f "$RUN_ENV_FILE" ]; then
    rm -f -- "$RUN_ENV_FILE" || cleanup_code=1
  fi
  if [ "$exit_code" -ne 0 ]; then
    exit "$exit_code"
  fi
  exit "$cleanup_code"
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

INSTANCE_PROJECT_NAME="$(resolve_config_value "COMPOSE_PROJECT_NAME" "admincore")"
[[ "$INSTANCE_PROJECT_NAME" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || die 'COMPOSE_PROJECT_NAME zawiera niedozwolone znaki'
[ "${#INSTANCE_PROJECT_NAME}" -le 39 ] || die 'COMPOSE_PROJECT_NAME jest zbyt długi dla sieci restore drillu'
prepare_scratch_tmp_dir

exec {LOCK_FD}>"${SCRATCH_TMP_DIR}/restore-drill.lock"
flock -n "$LOCK_FD" || die 'Restore drill już działa dla tej instancji'

if [ "$1" = "--recover-scratch" ]; then
  has_instance_orphans || exit 0
  remove_verified_instance_resources
  exit 0
fi

assert_no_instance_orphans
RESTORE_DRILL_ENABLED="$(resolve_config_value "RESTORE_DRILL_ENABLED" "false")"
RESTORE_DRILL_ONCE="$(resolve_config_value "RESTORE_DRILL_ONCE" "false")"
[ "$RESTORE_DRILL_ENABLED" = "true" ] || die 'RESTORE_DRILL_ENABLED must equal true'
[ "$RESTORE_DRILL_ONCE" = "true" ] || die 'RESTORE_DRILL_ONCE must equal true'
RESTORE_DRILL_REPORT_TOKEN="$(resolve_config_value "RESTORE_DRILL_REPORT_TOKEN" "")"
[ -n "$RESTORE_DRILL_REPORT_TOKEN" ] || die 'Brak RESTORE_DRILL_REPORT_TOKEN'
ADMINCORE_API_IMAGE="$(resolve_config_value "ADMINCORE_API_IMAGE" "admincore-api:local")"
assert_admincore_archive_crypto_cli "$ADMINCORE_API_IMAGE"

RUN_ID="$(openssl rand -hex 16)"
RUN_PROJECT="${INSTANCE_PROJECT_NAME}_restore_drill_${RUN_ID}"
AUDIT_NETWORK="${INSTANCE_PROJECT_NAME}_restore_drill_audit"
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
RUN_ENV_FILE="${SCRATCH_TMP_DIR}/run-${RUN_ID}.env"
(set -o noclobber; : > "$RUN_ENV_FILE") || die 'Nie można utworzyć pliku środowiska restore drillu'
chmod 600 "$RUN_ENV_FILE"
SCRATCH_PASSWORD="$(openssl rand -hex 32)"
SCRATCH_JWT_SECRET="$(openssl rand -hex 32)"
printf '%s\n' \
  "RESTORE_DRILL_RUN_ID=$RUN_ID" \
  "RESTORE_DRILL_INSTANCE_PROJECT=$INSTANCE_PROJECT_NAME" \
  "RESTORE_DRILL_AUDIT_NETWORK=$AUDIT_NETWORK" \
  "RESTORE_DRILL_SCRATCH_PASSWORD=$SCRATCH_PASSWORD" \
  "RESTORE_DRILL_SCRATCH_JWT_SECRET=$SCRATCH_JWT_SECRET" \
  "RESTORE_DRILL_REPORT_TOKEN=$RESTORE_DRILL_REPORT_TOKEN" > "$RUN_ENV_FILE"
unset RESTORE_DRILL_REPORT_TOKEN SCRATCH_PASSWORD SCRATCH_JWT_SECRET

COMPOSE_CMD=(
  docker compose --project-name "$RUN_PROJECT" --env-file "$ENV_FILE" --env-file "$RUN_ENV_FILE"
  -f "${DEPLOY_DIR}/compose.restore-drill.yaml"
)
"${COMPOSE_CMD[@]}" up -d --wait --wait-timeout 120 restore-drill-db
"${COMPOSE_CMD[@]}" run --rm --no-deps restore-drill-monthly
