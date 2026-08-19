backup_health_safe_value() {
  printf '%s' "${1:-}" | tr '\r\n' ' ' | tr -cd '[:alnum:] .,:_/@+-'
}
backup_health_get() {
  local file="$1" key="$2"
  [ -f "$file" ] || return 0
  grep -E "^${key} " "$file" 2>/dev/null | tail -n 1 | cut -d' ' -f2-
}
backup_health_set() {
  local file="$1" key="$2" value tmp
  value="$(backup_health_safe_value "${3:-}")"
  mkdir -p "$(dirname "$file")"
  tmp="${file}.tmp.$$"
  { grep -vE "^${key} " "$file" 2>/dev/null || true; printf '%s %s\n' "$key" "$value"; } > "$tmp"
  mv "$tmp" "$file"
}
backup_health_is_stale() {
  local now="$1" last="$2" max_age="$3"
  [ -z "$last" ] || [ "$last" = "0" ] || [ $((now - last)) -gt "$max_age" ]
}
