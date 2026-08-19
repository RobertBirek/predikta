#!/usr/bin/env bash

# This must remain a literal, never a configurable connection target.
RESTORE_DRILL_DATABASE="predikta_restore_drill"
readonly RESTORE_DRILL_DATABASE

restore_drill_assert_database() {
  if [ "${1:-}" != "predikta_restore_drill" ]; then
    printf '%s\n' 'restore drill requires the literal scratch database' >&2
    return 1
  fi
}

restore_drill_stage() {
  case "${1:-}" in
    download|decrypt|signature|checksums|schema|data|verify|cleanup)
      printf '%s\n' "$1"
      ;;
    *)
      printf '%s\n' unknown
      ;;
  esac
}
