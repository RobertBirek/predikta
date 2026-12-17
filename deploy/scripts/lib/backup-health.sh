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
backup_health_assert_state_directory() {
  local directory="$1" mode
  if [ -L "$directory" ] || [ ! -d "$directory" ]; then
    printf '%s\n' 'invalid backup health directory' >&2
    return 1
  fi
  mode="$(stat -c '%a' -- "$directory")" || return 1
  [[ "$mode" =~ ^[0-7]{3,4}$ ]] && [ $((8#$mode & 8#022)) -eq 0 ] || {
    printf '%s\n' 'unsafe backup health directory mode' >&2
    return 1
  }
}
backup_health_assert_regular_file_or_missing() {
  local file="$1"
  if [ -L "$file" ] || { [ -e "$file" ] && [ ! -f "$file" ]; }; then
    printf '%s\n' 'invalid backup health state file' >&2
    return 1
  fi
}
backup_health_prepare() {
  local directory="$1" owner="$2" state_file lock_file target
  [[ "$owner" =~ ^[0-9]+:[0-9]+$ ]] || {
    printf '%s\n' 'invalid backup health owner' >&2
    return 1
  }
  [ ! -L "$directory" ] || {
    printf '%s\n' 'invalid backup health directory' >&2
    return 1
  }
  mkdir -p -- "$directory" || return 1
  backup_health_assert_state_directory "$directory" || return 1

  # The init service has only CAP_CHOWN, so make the directory writable by root
  # only while normalizing the two known state files.
  chown --no-dereference 0:0 -- "$directory" || return 1
  backup_health_assert_state_directory "$directory" || return 1
  chmod 755 -- "$directory" || return 1

  state_file="${directory}/backup-health.state"
  lock_file="${state_file}.lock"
  for target in "$state_file" "$lock_file"; do
    backup_health_assert_regular_file_or_missing "$target" || return 1
    if [ ! -e "$target" ]; then
      (umask 077; : > "$target") || return 1
    fi
    backup_health_assert_regular_file_or_missing "$target" || return 1
    chown --no-dereference 0:0 -- "$target" || return 1
    chmod 600 -- "$target" || return 1
    chown --no-dereference "$owner" -- "$target" || return 1
  done
  chown --no-dereference "$owner" -- "$directory" || return 1
  backup_health_assert_state_directory "$directory"
}
backup_health_get() {
  local file="$1" key="$2"
  if ! backup_health_valid_key "$key"; then
    printf '%s\n' 'invalid backup health key' >&2
    return 1
  fi
  backup_health_assert_regular_file_or_missing "$file" || return 1
  [ -f "$file" ] || return 0
  awk -v key="$key" '$1 == key { value = substr($0, length(key) + 2); found = 1 } END { if (found) print value }' "$file"
}
backup_health_set() {
  local file="$1" key="$2" value tmp lock_fd directory lock_file owner
  if ! backup_health_valid_key "$key"; then
    printf '%s\n' 'invalid backup health key' >&2
    return 1
  fi
  value="$(backup_health_safe_value "$key" "${3:-}")"
  directory="$(dirname "$file")"
  [ ! -L "$directory" ] || return 1
  (umask 077; mkdir -p -- "$directory") || return 1
  backup_health_assert_state_directory "$directory" || return 1
  lock_file="${file}.lock"
  backup_health_assert_regular_file_or_missing "$file" || return 1
  backup_health_assert_regular_file_or_missing "$lock_file" || return 1
  (
    umask 077
    exec {lock_fd}>>"$lock_file" || exit 1
    flock -x "$lock_fd" || exit 1
    backup_health_assert_regular_file_or_missing "$file" || exit 1
    backup_health_assert_regular_file_or_missing "$lock_file" || exit 1
    chmod 600 "$lock_file" || exit 1
    owner=""
    if [ -f "$file" ]; then
      owner="$(stat -c '%u:%g' -- "$file")" || exit 1
    fi
    tmp="$(mktemp "$(dirname "$file")/.${file##*/}.tmp.XXXXXX")" || exit 1
    trap 'rm -f "$tmp"' EXIT
    if [ -f "$file" ]; then
      awk -v key="$key" '$1 != key' "$file" > "$tmp" || exit 1
    else
      : > "$tmp" || exit 1
    fi
    printf '%s %s\n' "$key" "$value" >> "$tmp" || exit 1
    chmod 600 "$tmp" || exit 1
    [ -z "$owner" ] || chown "$owner" "$tmp" || exit 1
    mv "$tmp" "$file" || exit 1
    chmod 600 "$file" || exit 1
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
