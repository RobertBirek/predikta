backup_health_safe_value() {
  local value
  value="$(printf '%s' "${1:-}" | tr '\r\n' ' ' | tr -cd '[:alnum:] .,:_/@+-')"

  if [[ "${value,,}" == *secret* ]] || [[ "$value" =~ (AKIA|ASIA)[A-Z0-9]{16} ]]; then
    printf '%s' redacted
    return
  fi

  case "$value" in
    success|failed|skipped|auth|create|prune|upload|unconfigured|redacted)
      printf '%s' "$value"
      ;;
    *)
      if [[ "$value" =~ ^[0-9]+$ ]] || [[ "$value" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]]; then
        printf '%s' "$value"
      else
        printf '%s' redacted
      fi
      ;;
  esac
}
backup_health_valid_key() {
  [[ "${1:-}" =~ ^[a-z][a-z0-9_]*$ ]]
}
backup_health_get() {
  local file="$1" key="$2"
  if ! backup_health_valid_key "$key"; then
    printf '%s\n' 'invalid backup health key' >&2
    return 1
  fi
  [ -f "$file" ] || return 0
  awk -v key="$key" '$1 == key { value = substr($0, length(key) + 2); found = 1 } END { if (found) print value }' "$file"
}
backup_health_set() {
  local file="$1" key="$2" value tmp lock_fd
  if ! backup_health_valid_key "$key"; then
    printf '%s\n' 'invalid backup health key' >&2
    return 1
  fi
  value="$(backup_health_safe_value "${3:-}")"
  mkdir -p "$(dirname "$file")"
  (
    umask 077
    exec {lock_fd}>"${file}.lock"
    flock -x "$lock_fd"
    chmod 600 "${file}.lock"
    tmp="$(mktemp "$(dirname "$file")/.${file##*/}.tmp.XXXXXX")"
    trap 'rm -f "$tmp"' EXIT
    if [ -f "$file" ]; then
      awk -v key="$key" '$1 != key' "$file" > "$tmp" || exit 1
    else
      : > "$tmp"
    fi
    printf '%s %s\n' "$key" "$value" >> "$tmp"
    chmod 600 "$tmp"
    mv "$tmp" "$file"
    chmod 600 "$file"
    tmp=""
    trap - EXIT
  )
}
backup_health_is_stale() {
  local now="$1" last="$2" max_age="$3"
  if ! [[ "$now" =~ ^[0-9]+$ ]] || ! [[ "$last" =~ ^[1-9][0-9]*$ ]] || ! [[ "$max_age" =~ ^[0-9]+$ ]]; then
    return 0
  fi
  [ $((10#$now - 10#$last)) -gt $((10#$max_age)) ]
}
