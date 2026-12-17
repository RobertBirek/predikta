#!/usr/bin/env bash
# Monitor zdrowia stacka Predikta (uruchamiany z hosta, np. przez systemd timer).
# Wykrywa: niezdrowe/zatrzymane kontenery, nowe restarty od poprzedniego sprawdzenia
# (sygnał crash-loops, np. realtime z 2026-08-16) oraz niedostępne URL-e.
# Alert: POST JSON na ${STACK_HEALTH_ALERT_URL} (ntfy.sh / gotify / dowolny webhook)
# + log do ${DATA_ROOT:-deploy/volumes}/logs/stack-health.log.
# Exit 0 = OK, 1 = problemy.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"
source "${SCRIPT_DIR}/lib/backup-health.sh"

# Bez deploy/.env nie ma czego monitorować.
if [ ! -f "${ENV_FILE}" ]; then
  printf 'Brak %s — pomijam monitoring.\n' "${ENV_FILE}" >&2
  exit 0
fi

# Selektywny odczyt zmiennych z deploy/.env — NIE source'ujemy całości,
# żeby nie eksportować wszystkich sekretów stacka do środowiska procesu.
read_env_keys() {
  local pattern="$1"
  sed -n "s/^\(${pattern}\)=\(.*\)$/\1=\2/p" "${ENV_FILE}" | tail -1
}

DATA_ROOT_VALUE="$(read_env_keys 'DATA_ROOT')"
APP_BASE_URL_VALUE="$(read_env_keys 'APP_BASE_URL')"
VITE_SUPABASE_URL_VALUE="$(read_env_keys 'VITE_SUPABASE_URL')"
ALERT_URL_VALUE="$(read_env_keys 'STACK_HEALTH_ALERT_URL')"
RESTART_THRESHOLD_VALUE="$(read_env_keys 'STACK_HEALTH_RESTART_DELTA_THRESHOLD')"
REALERT_VALUE="$(read_env_keys 'STACK_HEALTH_REALERT_SECONDS')"
BACKUP_MAX_AGE_VALUE="$(read_env_keys 'BACKUP_MAX_AGE_SECONDS')"
BACKUP_OFFSITE_MAX_AGE_VALUE="$(read_env_keys 'BACKUP_OFFSITE_MAX_AGE_SECONDS')"
RESTORE_DRILL_MAX_AGE_VALUE="$(read_env_keys 'RESTORE_DRILL_MAX_AGE_SECONDS')"
RESTORE_DRILL_ENABLED_VALUE="$(read_env_keys 'RESTORE_DRILL_ENABLED')"

# DATA_ROOT w deploy/.env bywa względne ("./volumes") — rozwiąż względem deploy/.
DATA_ROOT="${DATA_ROOT_VALUE#DATA_ROOT=}"
DATA_ROOT="${DATA_ROOT:-./volumes}"
case "${DATA_ROOT}" in
  /*) ;;
  *) DATA_ROOT="${DEPLOY_DIR}/${DATA_ROOT}" ;;
esac
STATE_DIR="${DATA_ROOT}/logs"
STATE_FILE="${STATE_DIR}/stack-health.state"
LOG_FILE="${STATE_DIR}/stack-health.log"
BACKUP_HEALTH_FILE="${DATA_ROOT}/backup-health/backup-health.state"
ALERT_URL="${ALERT_URL_VALUE#STACK_HEALTH_ALERT_URL=}"
# Restarty od poprzedniego sprawdzenia traktuj jako problem, gdy przybyło ich > tyle.
RESTART_DELTA_THRESHOLD="${RESTART_THRESHOLD_VALUE#STACK_HEALTH_RESTART_DELTA_THRESHOLD=}"
RESTART_DELTA_THRESHOLD="${RESTART_DELTA_THRESHOLD:-2}"
# Nie spamuj: ten sam problem alertuj nie częściej niż co N sekund.
REALERT_SECONDS="${REALERT_VALUE#STACK_HEALTH_REALERT_SECONDS=}"
REALERT_SECONDS="${REALERT_SECONDS:-1800}"
BACKUP_MAX_AGE_SECONDS="${BACKUP_MAX_AGE_VALUE#BACKUP_MAX_AGE_SECONDS=}"
BACKUP_MAX_AGE_SECONDS="${BACKUP_MAX_AGE_SECONDS:-108000}"
BACKUP_OFFSITE_MAX_AGE_SECONDS="${BACKUP_OFFSITE_MAX_AGE_VALUE#BACKUP_OFFSITE_MAX_AGE_SECONDS=}"
BACKUP_OFFSITE_MAX_AGE_SECONDS="${BACKUP_OFFSITE_MAX_AGE_SECONDS:-108000}"
RESTORE_DRILL_MAX_AGE_SECONDS="${RESTORE_DRILL_MAX_AGE_VALUE#RESTORE_DRILL_MAX_AGE_SECONDS=}"
RESTORE_DRILL_MAX_AGE_SECONDS="${RESTORE_DRILL_MAX_AGE_SECONDS:-3024000}"
RESTORE_DRILL_ENABLED="${RESTORE_DRILL_ENABLED_VALUE#RESTORE_DRILL_ENABLED=}"

# URL-e do sprawdzania (z deploy/.env).
APP_BASE_URL="${APP_BASE_URL_VALUE#APP_BASE_URL=}"
VITE_SUPABASE_URL="${VITE_SUPABASE_URL_VALUE#VITE_SUPABASE_URL=}"

COMPOSE_CMD=(docker compose --env-file "${ENV_FILE}" -f "${DEPLOY_DIR}/compose.yaml")
if [ -f "${DEPLOY_DIR}/compose.override.yaml" ]; then
  COMPOSE_CMD+=(-f "${DEPLOY_DIR}/compose.override.yaml")
fi

mkdir -p "${STATE_DIR}"
touch "${STATE_FILE}" "${LOG_FILE}"

ts() { date -u +"%Y-%m-%dT%H:%M:%SZ"; }

log() { printf '%s %s\n' "$(ts)" "$*" >> "${LOG_FILE}"; }

alert() {
  local title="$1" message="$2" payload
  log "ALERT ${title}: ${message}"
  if [ -n "${ALERT_URL}" ]; then
    # Bezpieczna serializacja JSON przez python3 (escapowanie znaków specjalnych).
    payload="$(python3 -c '
import json, sys
print(json.dumps({"title": sys.argv[1], "message": sys.argv[2], "timestamp": sys.argv[3]}))
' "${title}" "${message}" "$(ts)")"
    curl -sS --max-time 15 -X POST "${ALERT_URL}" \
      -H "Content-Type: application/json" \
      -d "${payload}" \
      >> "${LOG_FILE}" 2>&1 || log "ALERT_SEND_FAILED"
  fi
}

state_get() {
  local key="$1"
  grep -E "^${key} " "${STATE_FILE}" 2>/dev/null | tail -1 | awk '{print $2}' || true
}

state_set() {
  local key="$1" value="$2"
  grep -vE "^${key} " "${STATE_FILE}" > "${STATE_FILE}.tmp" 2>/dev/null || true
  printf '%s %s\n' "${key}" "${value}" >> "${STATE_FILE}.tmp"
  mv "${STATE_FILE}.tmp" "${STATE_FILE}"
}

check_backup_freshness() {
  local kind="$1" max_age="$2" success_at throttle_key last_alert
  success_at="$(backup_health_get "${BACKUP_HEALTH_FILE}" "${kind}_success_at")"
  throttle_key="alerted:backup-${kind}"

  if backup_health_is_stale "${now}" "${success_at}" "${max_age}"; then
    problems=$((problems + 1))
    last_alert="$(state_get "${throttle_key}")"
    if [ -z "${last_alert}" ] || [ $((now - last_alert)) -ge "${REALERT_SECONDS}" ]; then
      alert "Predikta stack: kopia przeterminowana" "${kind}: brak aktualnego sukcesu backupu"
      state_set "${throttle_key}" "${now}"
    else
      log "PROBLEM (throttled) ${kind}: brak aktualnego sukcesu backupu"
    fi
  else
    state_set "${throttle_key}" "0"
  fi
}

check_backup_failure() {
  local kind="$1" result stage throttle_key last_alert
  result="$(backup_health_get "${BACKUP_HEALTH_FILE}" "${kind}_last_result")"
  throttle_key="alerted:backup-${kind}-failed"

  if [ "${result}" != "failed" ]; then
    state_set "${throttle_key}" "0"
    return
  fi

  stage="$(backup_health_safe_value "${kind}_last_error_stage" "$(backup_health_get "${BACKUP_HEALTH_FILE}" "${kind}_last_error_stage")")"
  problems=$((problems + 1))
  last_alert="$(state_get "${throttle_key}")"
  if [ -z "${last_alert}" ] || [ $((now - last_alert)) -ge "${REALERT_SECONDS}" ]; then
    alert "Predikta stack: backup nieudany" "${kind}: bieżący backup nieudany (etap=${stage})"
    state_set "${throttle_key}" "${now}"
  else
    log "PROBLEM (throttled) ${kind}: bieżący backup nieudany (etap=${stage})"
  fi
}

# ---- Kontenery ----
problems=0
now="$(date +%s)"

while IFS= read -r line; do
  [ -z "${line}" ] && continue
  name="${line%%|*}"
  rest="${line#*|}"
  state="${rest%%|*}"
  health="${rest#*|}"

  problem=""

  if [ "${state}" != "running" ]; then
    service_name="$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.service" }}' "${name}" 2>/dev/null || true)"
    exit_code="$(docker inspect -f '{{.State.ExitCode}}' "${name}" 2>/dev/null || printf '%s' unknown)"
    if [ "${state}" = "exited" ] && [ "${service_name}" = "backup-health-init" ] && [ "${exit_code}" = "0" ]; then
      state_set "alerted:${name}" "0"
      continue
    fi
    problem="kontener ${name} nie działa (state=${state})"
  elif [ "${health}" != "healthy" ] && [ "${health}" != "" ] && [ "${health}" != "starting" ]; then
    problem="kontener ${name} niezdrowy (health=${health})"
  fi

  # Crash-loop: nowe restarty od poprzedniego sprawdzenia.
  restarts="$(docker inspect -f '{{.RestartCount}}' "${name}" 2>/dev/null || echo 0)"
  prev="$(state_get "restarts:${name}")"
  if [ -n "${prev}" ] && [ "${restarts}" -gt "${prev}" ]; then
    delta=$((restarts - prev))
    if [ "${delta}" -gt "${RESTART_DELTA_THRESHOLD}" ]; then
      problem="${problem:-}${problem:+; }restarty +${delta} (crash loop?) dla ${name}"
    fi
  fi
  state_set "restarts:${name}" "${restarts}"

  if [ -n "${problem}" ]; then
    problems=$((problems + 1))
    last_key="alerted:${name}"
    last_alert="$(state_get "${last_key}")"
    if [ -z "${last_alert}" ] || [ $((now - last_alert)) -ge "${REALERT_SECONDS}" ]; then
      alert "Predikta stack: problem" "${problem}"
      state_set "${last_key}" "${now}"
    else
      log "PROBLEM (throttled) ${problem}"
    fi
  else
    # Stan wrócił do normy — wyczyść throttle, by następny problem alertował od razu.
    state_set "alerted:${name}" "0"
  fi
done < <("${COMPOSE_CMD[@]}" ps -a --format '{{.Name}}|{{.State}}|{{.Health}}' 2>/dev/null || true)

# Zachowaj monitorowanie po pierwszej próbie odtworzenia, o ile nie wyłączono go jawnie.
if [[ -z "$RESTORE_DRILL_ENABLED" && -n "$(backup_health_get "$BACKUP_HEALTH_FILE" drill_last_result)" ]]; then
  RESTORE_DRILL_ENABLED=true
fi
# ---- Świeżość backupów ----
check_backup_failure local
check_backup_freshness local "${BACKUP_MAX_AGE_SECONDS}"
offsite_result="$(backup_health_get "${BACKUP_HEALTH_FILE}" offsite_last_result)"
case "${offsite_result}" in
  success)
    state_set "alerted:backup-offsite-failed" "0"
    check_backup_freshness offsite "${BACKUP_OFFSITE_MAX_AGE_SECONDS}"
    ;;
  failed)
    check_backup_failure offsite
    check_backup_freshness offsite "${BACKUP_OFFSITE_MAX_AGE_SECONDS}"
    ;;
  *)
    state_set "alerted:backup-offsite" "0"
    state_set "alerted:backup-offsite-failed" "0"
    ;;
esac
if [ "${RESTORE_DRILL_ENABLED}" = "true" ]; then
  check_backup_freshness drill "${RESTORE_DRILL_MAX_AGE_SECONDS}"
fi

# ---- URL-e ----
if [ -n "${APP_BASE_URL:-}" ]; then
  code="$(curl -ksS -o /dev/null -w '%{http_code}' --max-time 20 "${APP_BASE_URL}/")" || code=000
  if [ "${code}" -lt 200 ] || [ "${code}" -ge 400 ]; then
    problems=$((problems + 1))
    alert "Predikta stack: frontend niedostępny" "HTTP ${code} na ${APP_BASE_URL}/"
  fi
fi

if [ -n "${VITE_SUPABASE_URL:-}" ]; then
  code="$(curl -ksS -o /dev/null -w '%{http_code}' --max-time 20 "${VITE_SUPABASE_URL}/rest/v1/")" || code=000
  # 404/401/400 z PostgREST oznacza, że żyje; tylko brak odpowiedzi to problem.
  if [ "${code}" = "000" ]; then
    problems=$((problems + 1))
    alert "Predikta stack: Supabase niedostępny" "brak odpowiedzi z ${VITE_SUPABASE_URL}/rest/v1/"
  fi
fi

check_operations() {
  local kind="$1" detail="$2" key="alerted:ops-$1" previous
  if [[ -z "$detail" ]]; then
    state_set "$key" 0
    return
  fi
  problems=$((problems + 1))
  previous="$(state_get "$key")"
  if [[ -z "$previous" ]] || (( now - previous >= REALERT_SECONDS )); then
    alert "Predikta $kind" "$detail"
    state_set "$key" "$now"
  else
    log "PROBLEM (throttled) $kind $detail"
  fi
}

# Zapas dla odtworzenia to dwa archiwa, ich rozpakowana zawartość i rezerwa.
drill_space() {
  local key value path bytes required
  local -a limits=()
  for key in RESTORE_DRILL_MAX_ARCHIVE_BYTES RESTORE_DRILL_MAX_DECOMPRESSED_BYTES RESTORE_DRILL_WORK_RESERVE_BYTES; do
    value="$(read_env_keys "$key")"
    value="${value#*=}"
    [[ -z "$value" || "$value" =~ ^[1-9][0-9]{0,15}$ ]] || return 1
    limits+=("$value")
  done
  required=$((2 * ${limits[0]:-10737418240} + ${limits[1]:-21474836480} + ${limits[2]:-67108864}))
  path="$(read_env_keys RESTORE_DRILL_WORK_ROOT)"
  path="${path#*=}"
  bytes=$(df -B1 --output=avail -- "${path:-/var/tmp/predikta-restore-drill}" | tail -1) || return 1
  [[ "$bytes" =~ ^[[:space:]]*[0-9]+$ ]] || return 1
  if (( bytes < required + 2147483648 )); then
    printf 'Mało miejsca do odtwarzania, wolne bajty %s, wymagane %s plus 2 GiB zapasu' "$bytes" "$required"
  fi
}

if [[ "$RESTORE_DRILL_ENABLED" == true ]]; then
  check_backup_failure drill
  detail=$(drill_space) || detail="Brak pomiaru miejsca na odtworzenie"
  check_operations dysk "$detail"
fi

retry=false
if [[ -f "$DEPLOY_DIR/../.runtime/enable-draw-retry" && "$problems" -eq 0 ]]; then
  retry=true
fi
if result=$(python3 -B "$SCRIPT_DIR/lib/draw_watch.py" "$retry" "${COMPOSE_CMD[@]}"); then
  if [[ -n "$result" ]]; then log "$result"; fi
  check_operations losowania ""
else
  check_operations losowania "${result:-Błąd monitora losowań}"
fi

if [ "${problems}" -gt 0 ]; then
  log "SUMMARY problems=${problems}"
  exit 1
fi

log "SUMMARY ok"
exit 0
