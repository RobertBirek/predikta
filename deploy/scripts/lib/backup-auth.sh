#!/usr/bin/env bash

backup_auth_get_dsn() {
  printf 'postgresql://postgres:%s@%s:%s/%s?sslmode=require' \
    "${POSTGRES_PASSWORD_URI}" \
    "${POSTGRES_HOST:-db}" \
    "${POSTGRES_PORT:-5432}" \
    "${POSTGRES_DB:-postgres}"
}

backup_auth_mint_jwt() {
  local jwt_secret="$1" super_admin_id="$2"
  JWT_SECRET_FOR_SIGN="$jwt_secret" SUPER_ADMIN_ID_FOR_SIGN="$super_admin_id" python3 - <<'PY'
import base64, hashlib, hmac, json, os, time
secret = os.environ["JWT_SECRET_FOR_SIGN"]; sub = os.environ["SUPER_ADMIN_ID_FOR_SIGN"]
def b64(d): return base64.urlsafe_b64encode(d).rstrip(b"=")
h = json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode()
p = json.dumps({"sub": sub, "role": "authenticated", "aud": "authenticated", "iss": "supabase", "iat": int(time.time()), "exp": int(time.time()) + 3600}, separators=(",", ":")).encode()
si = b".".join([b64(h), b64(p)])
print((si + b"." + b64(hmac.new(secret.encode(), si, hashlib.sha256).digest())).decode())
PY
}

backup_auth_get_super_admin_id() {
  psql "$(backup_auth_get_dsn)" -tA -c "SELECT user_id FROM public.user_roles WHERE role='super_admin' ORDER BY user_id LIMIT 1;" | tr -d '[:space:]'
}
