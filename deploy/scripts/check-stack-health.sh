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

# Bez deploy/.env nie ma czego monitorować.
if [ ! -f "${ENV_FILE}" ]; then
  printf 'Brak %s — pomijam monitoring.\n' "${ENV_FILE}" >&2
  exit 0
fi

set -a
. "${ENV_FILE}"
set +a

# DATA_ROOT w deploy/.env bywa względne ("./volumes") — rozwiąż względem deploy/.
DATA_ROOT="${DATA_ROOT:-./volumes}"
case "${DATA_ROOT}" in
  /*) ;;
  *) DATA_ROOT="${DEPLOY_DIR}/${DATA_ROOT}" ;;
esac
STATE_DIR="${DATA_ROOT}/logs"
STATE_FILE="${STATE_DIR}/stack-health.state"
LOG_FILE="${STATE_DIR}/stack-health.log"
ALERT_URL="${STACK_HEALTH_ALERT_URL:-}"
# Restarty od poprzedniego sprawdzenia traktuj jako problem, gdy przybyło ich > tyle.
RESTART_DELTA_THRESHOLD="${STACK_HEALTH_RESTART_DELTA_THRESHOLD:-2}"
# Nie spamuj: ten sam problem alertuj nie częściej niż co N sekund.
REALERT_SECONDS="${STACK_HEALTH_REALERT_SECONDS:-1800}"

COMPOSE_CMD=(docker compose --env-file "${ENV_FILE}" -f "${DEPLOY_DIR}/compose.yaml")
if [ -f "${DEPLOY_DIR}/compose.override.yaml" ]; then
  COMPOSE_CMD+=(-f "${DEPLOY_DIR}/compose.override.yaml")
fi

mkdir -p "${STATE_DIR}"
touch "${STATE_FILE}" "${LOG_FILE}"

ts() { date -u +"%Y-%m-%dT%H:%M:%SZ"; }

log() { printf '%s %s\n' "$(ts)" "$*" >> "${LOG_FILE}"; }

alert() {
  local title="$1" message="$2"
  log "ALERT ${title}: ${message}"
  if [ -n "${ALERT_URL}" ]; then
    curl -ksS --max-time 15 -X POST "${ALERT_URL}" \
      -H "Content-Type: application/json" \
      -d "{\"title\":\"${title}\",\"message\":\"${message}\",\"timestamp\":\"$(ts)\"}" \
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

# ---- URL-e ----
if [ -n "${APP_BASE_URL:-}" ]; then
  code="$(curl -ksS -o /dev/null -w '%{http_code}' --max-time 20 "${APP_BASE_URL}/" || echo 000)"
  if [ "${code}" -lt 200 ] || [ "${code}" -ge 400 ]; then
    problems=$((problems + 1))
    alert "Predikta stack: frontend niedostępny" "HTTP ${code} na ${APP_BASE_URL}/"
  fi
fi

if [ -n "${VITE_SUPABASE_URL:-}" ]; then
  code="$(curl -ksS -o /dev/null -w '%{http_code}' --max-time 20 "${VITE_SUPABASE_URL}/rest/v1/" || echo 000)"
  # 404/401/400 z PostgREST oznacza, że żyje; tylko brak odpowiedzi to problem.
  if [ "${code}" = "000" ]; then
    problems=$((problems + 1))
    alert "Predikta stack: Supabase niedostępny" "brak odpowiedzi z ${VITE_SUPABASE_URL}/rest/v1/"
  fi
fi

if [ "${problems}" -gt 0 ]; then
  log "SUMMARY problems=${problems}"
  exit 1
fi

log "SUMMARY ok"
exit 0
