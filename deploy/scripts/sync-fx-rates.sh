#!/usr/bin/env bash
# Daily FX-rate refresh: triggers the ai-providers Edge Function `sync_fx_rates`
# action (NBP → fx_rates, with sync-job + audit logging). Designed for cron.
#
# Auth: mints a short-lived super_admin user JWT signed with the deployment's
# JWT_SECRET (the same secret GoTrue validates against). The super_admin id is
# resolved from the DB at runtime, so nothing environment-specific is hardcoded.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || { printf 'Brak wymaganej komendy: %s\n' "$1" >&2; exit 1; }
}
require_cmd docker
require_cmd curl
require_cmd python3
require_cmd mktemp

[ -f "${ENV_FILE}" ] || { printf 'Brak %s\n' "${ENV_FILE}" >&2; exit 1; }
set -a; . "${ENV_FILE}"; set +a

COMPOSE=(docker compose --env-file "${ENV_FILE}" -f "${DEPLOY_DIR}/compose.yaml")
KONG_URL="http://127.0.0.1:8000/functions/v1/ai-providers"
TS="$(date -Is)"
TMP_HEADERS="$(mktemp)"

cleanup() {
  rm -f "${TMP_HEADERS}"
}
trap cleanup EXIT

# Resolve a super_admin user id (stable system account preferred).
SUPER_ADMIN_ID="$("${COMPOSE[@]}" exec -T db psql -U postgres -d "${POSTGRES_DB:-postgres}" -tA \
  -c "SELECT user_id FROM public.user_roles WHERE role='super_admin' ORDER BY user_id LIMIT 1;" | tr -d '[:space:]')"
if [ -z "${SUPER_ADMIN_ID}" ]; then
  printf '%s sync-fx-rates: brak użytkownika super_admin\n' "${TS}" >&2
  exit 1
fi

JWT="$(JWT_SECRET_FOR_SIGN="${JWT_SECRET}" SUPER_ADMIN_ID_FOR_SIGN="${SUPER_ADMIN_ID}" python3 - <<'PY'
import os, time, json, hmac, hashlib, base64
secret = os.environ.get("JWT_SECRET_FOR_SIGN", "")
sub = os.environ.get("SUPER_ADMIN_ID_FOR_SIGN", "")
if not secret or not sub:
  raise SystemExit(1)
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b'=')
now = int(time.time())
seg = b64(json.dumps({"alg":"HS256","typ":"JWT"}, separators=(',',':')).encode()) + b'.' + \
      b64(json.dumps({"sub":sub,"role":"authenticated","aud":"authenticated","iss":"supabase","iat":now,"exp":now+300}, separators=(',',':')).encode())
sig = b64(hmac.new(secret.encode(), seg, hashlib.sha256).digest())
print((seg + b'.' + sig).decode())
PY
)"

{
  printf 'Authorization: Bearer %s\n' "${JWT}"
  printf 'apikey: %s\n' "${ANON_KEY}"
  printf 'Content-Type: application/json\n'
} > "${TMP_HEADERS}"
chmod 600 "${TMP_HEADERS}"

RESPONSE="$(curl -sS -X POST "${KONG_URL}" \
  -H @"${TMP_HEADERS}" \
  -d '{"action":"sync_fx_rates"}')"

printf '%s sync-fx-rates: %s\n' "${TS}" "${RESPONSE}"

# Non-zero exit if the function did not report success, so cron/monitoring notices.
printf '%s' "${RESPONSE}" | grep -q '"success":true' || { printf '%s sync-fx-rates: FAILED\n' "${TS}" >&2; exit 1; }
