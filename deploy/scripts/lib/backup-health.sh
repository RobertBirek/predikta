backup_health_safe_value() {
  local key="$1" value
  value="$(printf '%s' "${2:-}" | tr '\r\n' ' ' | tr -cd '[:alnum:] .,:_/@+-')"

  if [[ "${value,,}" == *secret* ]] || [[ "$value" =~ (AKIA|ASIA)[A-Z0-9]{16} ]]; then
    printf '%s' redacted
    return
  fi

  case "$key" in
    *_at)
      if [[ "$value" =~ ^[0-9]+$ ]] || [[ "$value" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]]; then
        printf '%s' "$value"
      else
        printf '%s' redacted
      fi
      ;;
    *_last_result)
      case "$value" in
        success|failed|skipped)
          printf '%s' "$value"
          ;;
        *)
          printf '%s' redacted
          ;;
      esac
      ;;
    *_last_error_stage|*_last_stage)
      case "$value" in
        auth|create|prune|upload|download|decrypt|signature|checksums|schema|data|fetch|preflight|restore|verify|cleanup|unconfigured|unknown)
          printf '%s' "$value"
          ;;
        *)
          printf '%s' redacted
          ;;
      esac
      ;;
    drill_last_run_id)
      [[ "$value" =~ ^[a-f0-9]{32}$ ]] && printf '%s' "$value" || printf '%s' redacted
      ;;
    *)
      printf '%s' redacted
      ;;
  esac
}
backup_health_is_bash_integer() {
  local value="${1:-}"
  [[ "$value" =~ ^(0|[1-9][0-9]*)$ ]] || return 1
  if [ "${#value}" -lt 19 ]; then
    return 0
  fi
  [ "${#value}" -eq 19 ] && [[ "$value" < "9223372036854775808" ]]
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
  value="$(backup_health_safe_value "$key" "${3:-}")"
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
  if ! backup_health_is_bash_integer "$now" || ! backup_health_is_bash_integer "$last" || ! backup_health_is_bash_integer "$max_age"; then
    return 0
  fi
  [ "$last" = "0" ] || [ $((10#$now - 10#$last)) -gt $((10#$max_age)) ]
}
