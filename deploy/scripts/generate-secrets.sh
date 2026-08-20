#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"
TEMPLATE_FILE="${DEPLOY_DIR}/.env.template"

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    printf 'Brak wymaganej komendy: %s\n' "$1" >&2
    exit 1
  }
}

require_cmd openssl
require_cmd python3
require_cmd sed
require_cmd grep

if [ ! -f "${ENV_FILE}" ]; then
  cp "${TEMPLATE_FILE}" "${ENV_FILE}"
fi

env_value_is_empty() {
  local key="$1"
  python3 - "${ENV_FILE}" "$key" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
key = sys.argv[2]
value = None
for line in path.read_text().splitlines():
    if line.startswith(f"{key}="):
        value = line[len(key) + 1:]

sys.exit(0 if value is None or not value.strip() else 1)
PY
}

env_value() {
  local key="$1"
  python3 - "${ENV_FILE}" "$key" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
key = sys.argv[2]
value = ""
for line in path.read_text().splitlines():
    if line.startswith(f"{key}="):
        value = line[len(key) + 1:]
print(value)
PY
}

replace_empty_value() {
  local key="$1"
  local value="$2"
  python3 - "${ENV_FILE}" "$key" "$value" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
key = sys.argv[2]
value = sys.argv[3]
lines = path.read_text().splitlines(keepends=True)
found = False
updated = []
for line in lines:
    if line.startswith(f"{key}="):
        found = True
        if not line[len(key) + 1:].strip():
            updated.append(f"{key}={value}" + ("\n" if line.endswith("\n") else ""))
            continue
    updated.append(line)

if not found:
    if updated and not updated[-1].endswith("\n"):
        updated.append("\n")
    updated.append(f"{key}={value}\n")

path.write_text("".join(updated))
PY
}

ANON_KEY_IS_EMPTY=false
RESTORE_DRILL_REPORT_TOKEN_IS_EMPTY=false
if env_value_is_empty ANON_KEY; then
  ANON_KEY_IS_EMPTY=true
fi
if env_value_is_empty RESTORE_DRILL_REPORT_TOKEN; then
  RESTORE_DRILL_REPORT_TOKEN_IS_EMPTY=true
fi

if [ -f "${ENV_FILE}" ] && [ "${1:-}" != "--force" ] && ! grep -q '__GENERATE_' "${ENV_FILE}" && [ "${ANON_KEY_IS_EMPTY}" = false ] && [ "${RESTORE_DRILL_REPORT_TOKEN_IS_EMPTY}" = false ]; then
  printf 'Plik %s nie zawiera placeholderów __GENERATE_*. Nic nie zmieniono. Użyj --force tylko po ręcznej weryfikacji.\n' "${ENV_FILE}" >&2
  exit 0
fi

generate_hex() {
  openssl rand -hex "$1"
}

generate_base64() {
  openssl rand -base64 "$1" | tr -d '\n'
}

generate_jwt() {
  local role="$1"
  local secret="$2"
  python3 - "$role" "$secret" <<'PY'
import base64
import hashlib
import hmac
import json
import sys
import time

role = sys.argv[1]
secret = sys.argv[2].encode()

header = {"alg": "HS256", "typ": "JWT"}
payload = {
    "role": role,
    "iss": "supabase",
    "aud": "authenticated",
    "iat": int(time.time()),
    "exp": int(time.time()) + 60 * 60 * 24 * 365 * 10,
}

def b64(data: bytes) -> bytes:
    return base64.urlsafe_b64encode(data).rstrip(b"=")

signing_input = b".".join([
    b64(json.dumps(header, separators=(",", ":")).encode()),
    b64(json.dumps(payload, separators=(",", ":")).encode()),
])
signature = b64(hmac.new(secret, signing_input, hashlib.sha256).digest())
print((signing_input + b"." + signature).decode())
PY
}

replace_placeholder() {
  local placeholder="$1"
  local value="$2"
  python3 - "$ENV_FILE" "$placeholder" "$value" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
placeholder = sys.argv[2]
value = sys.argv[3]
text = path.read_text()
path.write_text(text.replace(placeholder, value))
PY
}

JWT_SECRET_VALUE="$(generate_hex 32)"
ANON_KEY_VALUE="$(generate_jwt anon "${JWT_SECRET_VALUE}")"
SERVICE_ROLE_KEY_VALUE="$(generate_jwt service_role "${JWT_SECRET_VALUE}")"
POSTGRES_PASSWORD_VALUE="$(generate_base64 32)"
POSTGRES_PASSWORD_URI_VALUE="$(python3 - "${POSTGRES_PASSWORD_VALUE}" <<'PY'
import sys
import urllib.parse

print(urllib.parse.quote(sys.argv[1], safe=''))
PY
)"

replace_placeholder '__GENERATE_JWT_SECRET__' "${JWT_SECRET_VALUE}"
replace_placeholder '__GENERATE_ANON_KEY__' "${ANON_KEY_VALUE}"
replace_placeholder '__GENERATE_SERVICE_ROLE_KEY__' "${SERVICE_ROLE_KEY_VALUE}"
replace_placeholder '__GENERATE_POSTGRES_PASSWORD__' "${POSTGRES_PASSWORD_VALUE}"
replace_placeholder '__GENERATE_POSTGRES_PASSWORD_URI__' "${POSTGRES_PASSWORD_URI_VALUE}"
replace_placeholder '__GENERATE_BOOTSTRAP_CONFIG_ENCRYPTION_KEY__' "$(generate_base64 32)"
replace_placeholder '__GENERATE_BACKUP_ENCRYPTION_KEY__' "$(generate_base64 32)"
replace_placeholder '__GENERATE_RESTORE_DRILL_REPORT_TOKEN__' "$(generate_base64 32)"
replace_placeholder '__GENERATE_BOOTSTRAP_SETUP_TOKEN__' "$(generate_hex 24)"
replace_placeholder '__GENERATE_BACKUP_SIGNING_KEY__' "$(generate_base64 32)"
replace_placeholder '__GENERATE_PG_META_CRYPTO_KEY__' "$(generate_base64 32)"
replace_placeholder '__GENERATE_SECRET_KEY_BASE__' "$(generate_base64 48)"
replace_placeholder '__GENERATE_LOGFLARE_PUBLIC_ACCESS_TOKEN__' "$(generate_hex 24)"
replace_placeholder '__GENERATE_LOGFLARE_PRIVATE_ACCESS_TOKEN__' "$(generate_hex 24)"
replace_placeholder '__GENERATE_DASHBOARD_PASSWORD__' "$(generate_base64 24)"

if [ "${ANON_KEY_IS_EMPTY}" = true ]; then
  EXISTING_JWT_SECRET_VALUE="$(env_value JWT_SECRET)"
  if [ -z "${EXISTING_JWT_SECRET_VALUE}" ]; then
    printf 'Nie można wygenerować ANON_KEY: JWT_SECRET jest pusty.\n' >&2
    exit 1
  fi
  replace_empty_value ANON_KEY "$(generate_jwt anon "${EXISTING_JWT_SECRET_VALUE}")"
fi

if [ "${RESTORE_DRILL_REPORT_TOKEN_IS_EMPTY}" = true ]; then
  replace_empty_value RESTORE_DRILL_REPORT_TOKEN "$(generate_base64 32)"
fi

if grep -q '__GENERATE_REALTIME_ENC_KEY__' "${ENV_FILE}"; then
  echo "[generate-secrets] generating realtime encryption key ..."
  # Realtime v2 (Realtime.Crypto.encrypt!/1) przekazuje DB_ENC_KEY BEZ dekodowania
  # base64, wprost jako klucz :aes_128_ecb — musi mieć DOKŁADNIE 16 znaków (bajtów).
  # generate_base64 12 = 12 losowych bajtów -> 16 znaków base64 bez paddingu
  # (96 bitów entropii). Większe klucze = "Bad key size" i crash loop realtime.
  replace_placeholder '__GENERATE_REALTIME_ENC_KEY__' "$(generate_base64 12)"
fi

chmod 600 "${ENV_FILE}"
printf 'Sekrety zostały wygenerowane w %s\n' "${ENV_FILE}"

# Vault/pgsodium root key — persisted on the host and bind-mounted into db (see
# compose.override.yaml). Must exist before `docker compose up`, otherwise Docker
# would create a directory at the bind source. The db image expects 64 hex chars;
# losing/rotating this key makes all stored Vault secrets undecryptable.
DATA_ROOT_VALUE="$(grep -E '^DATA_ROOT=' "${ENV_FILE}" | head -1 | cut -d= -f2-)"
DATA_ROOT_VALUE="${DATA_ROOT_VALUE:-./volumes}"
case "${DATA_ROOT_VALUE}" in
  /*) PGSODIUM_DIR="${DATA_ROOT_VALUE}/pgsodium" ;;
  *)  PGSODIUM_DIR="${DEPLOY_DIR}/${DATA_ROOT_VALUE#./}/pgsodium" ;;
esac
PGSODIUM_KEY_FILE="${PGSODIUM_DIR}/pgsodium_root.key"
if [ ! -f "${PGSODIUM_KEY_FILE}" ]; then
  mkdir -p "${PGSODIUM_DIR}"
  generate_hex 32 > "${PGSODIUM_KEY_FILE}"
  chmod 600 "${PGSODIUM_KEY_FILE}"
  chown 105:0 "${PGSODIUM_KEY_FILE}" 2>/dev/null || true  # 105 = postgres uid in supabase/postgres
  printf 'Wygenerowano klucz Vault/pgsodium: %s\n' "${PGSODIUM_KEY_FILE}"
else
  printf 'Klucz Vault/pgsodium już istnieje: %s\n' "${PGSODIUM_KEY_FILE}"
fi

PG_SSL_DIR="${PGSODIUM_DIR%/pgsodium}/postgres"
PG_SSL_CERT_FILE="${PG_SSL_DIR}/server.crt"
PG_SSL_KEY_FILE="${PG_SSL_DIR}/server.key"
if [ ! -f "${PG_SSL_CERT_FILE}" ] || [ ! -f "${PG_SSL_KEY_FILE}" ]; then
  mkdir -p "${PG_SSL_DIR}"
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
    -subj "/CN=admincore-postgres" \
    -keyout "${PG_SSL_KEY_FILE}" \
    -out "${PG_SSL_CERT_FILE}" >/dev/null 2>&1
  chmod 600 "${PG_SSL_KEY_FILE}"
  chmod 644 "${PG_SSL_CERT_FILE}"
  chown 105:0 "${PG_SSL_KEY_FILE}" "${PG_SSL_CERT_FILE}" 2>/dev/null || true
  printf 'Wygenerowano cert SSL Postgresa: %s\n' "${PG_SSL_CERT_FILE}"
else
  printf 'Cert SSL Postgresa już istnieje: %s\n' "${PG_SSL_CERT_FILE}"
fi
