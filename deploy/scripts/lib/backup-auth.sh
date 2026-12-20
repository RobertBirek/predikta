#!/usr/bin/env bash

backup_auth_get_dsn() {
  printf 'postgresql://postgres:%s@%s:%s/%s?sslmode=require' \
    "${POSTGRES_PASSWORD_URI}" \
    "${POSTGRES_HOST:-db}" \
    "${POSTGRES_PORT:-5432}" \
    "${POSTGRES_DB:-postgres}"
}

backup_auth_get_super_admin_id() {
  psql "$(backup_auth_get_dsn)" -tA -c "SELECT r.user_id FROM public.user_roles r JOIN public.profiles p USING(user_id) WHERE r.role='super_admin' AND p.account_status='active' AND p.deleted_at IS NULL ORDER BY r.user_id LIMIT 1;" | tr -d '[:space:]'
}
