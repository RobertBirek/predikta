#!/usr/bin/env bash
# Fetches and authenticates the scratch-only backup without any database access.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/lib/restore-drill-guards.sh"

PAYLOAD_DIRECTORY=/payload
WORK_DIRECTORY="${RESTORE_DRILL_WORK_DIR:?}"
RUN_ID="${RESTORE_DRILL_RUN_ID:?}"
S3_BACKUP_SECRET_KEY="${S3_BACKUP_SECRET_KEY:?}"
BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:?}"
BACKUP_SIGNING_KEY="${BACKUP_SIGNING_KEY:?}"
TMP_DIRECTORY=""

die() {
  printf '%s\n' "$1" >&2
  exit 1
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Brak wymaganej komendy: $1"
}

cleanup() {
  local exit_code="$?"
  trap - EXIT INT TERM
  [ -z "$TMP_DIRECTORY" ] || rm -rf -- "$TMP_DIRECTORY"
  exit "$exit_code"
}

for command in install node stat tar; do
  require_cmd "$command"
done
restore_drill_assert_run_id "$RUN_ID" || die "Nieprawidłowy identyfikator runu restore drillu"
[ -d "$WORK_DIRECTORY" ] && [ ! -L "$WORK_DIRECTORY" ] || die "Katalog roboczy fetchera jest niebezpieczny"
[ -d "$PAYLOAD_DIRECTORY" ] && [ ! -L "$PAYLOAD_DIRECTORY" ] || die "Payload fetchera jest niebezpieczny"
[ "$(stat -c '%a' "$PAYLOAD_DIRECTORY")" = "700" ] || die "Payload fetchera musi mieć tryb 0700"
[ ! -e "$PAYLOAD_DIRECTORY/database.dump" ] && [ ! -e "$PAYLOAD_DIRECTORY/integrity.json" ] && [ ! -e "$PAYLOAD_DIRECTORY/verification-expectations.json" ] || die "Payload fetchera nie jest pusty"

RESTORE_DRILL_MAX_ARCHIVE_BYTES="${RESTORE_DRILL_MAX_ARCHIVE_BYTES:-10737418240}"
RESTORE_DRILL_MAX_DECOMPRESSED_BYTES="${RESTORE_DRILL_MAX_DECOMPRESSED_BYTES:-21474836480}"
RESTORE_DRILL_MAX_ARCHIVE_FILES="${RESTORE_DRILL_MAX_ARCHIVE_FILES:-4096}"
RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS="${RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS:-604800}"
for limit in \
  "$RESTORE_DRILL_MAX_ARCHIVE_BYTES" \
  "$RESTORE_DRILL_MAX_DECOMPRESSED_BYTES" \
  "$RESTORE_DRILL_MAX_ARCHIVE_FILES" \
  "$RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS"; do
  [[ "$limit" =~ ^[1-9][0-9]*$ ]] || die "Nieprawidłowy limit fetchera restore drillu"
done

umask 077
TMP_DIRECTORY="$(mktemp -d "${WORK_DIRECTORY}/fetch.XXXXXX")" || die "Nie można utworzyć katalogu fetchera"
trap cleanup EXIT INT TERM
export TMPDIR="$TMP_DIRECTORY"

archive_key="$(node "${SCRIPT_DIR}/s3-backup-sync.mjs" --latest-key --prefix scratch-full_ 2>/dev/null)" ||
  die "Nie można wybrać backupu scratch z S3"
[[ "$archive_key" =~ ^scratch-full_[A-Za-z0-9._-]*\.tar\.gz$ ]] || die "Klucz backupu scratch jest nieprawidłowy"

encrypted_archive="$TMP_DIRECTORY/backup.tar.gz.enc"
archive="$TMP_DIRECTORY/backup.tar.gz"
restore_directory="$TMP_DIRECTORY/restore"
mkdir -p "$restore_directory"

node "${SCRIPT_DIR}/s3-backup-sync.mjs" --download "$archive_key" --prefix scratch-full_ \
  --out "$encrypted_archive" --max-bytes "$RESTORE_DRILL_MAX_ARCHIVE_BYTES" >/dev/null 2>&1 ||
  die "Nie można pobrać backupu scratch z S3"
[ "$(stat -c %s "$encrypted_archive")" -le "$RESTORE_DRILL_MAX_ARCHIVE_BYTES" ] || die "Backup scratch przekracza limit"

BACKUP_ENCRYPTION_KEY="$BACKUP_ENCRYPTION_KEY" node /app/backup-archive-crypto.js decrypt \
  "$encrypted_archive" "$archive" >/dev/null 2>&1 || die "Nie można odszyfrować backupu scratch"
restore_drill_validate_scratch_full_archive \
  "$archive" "$RESTORE_DRILL_MAX_DECOMPRESSED_BYTES" "$RESTORE_DRILL_MAX_ARCHIVE_FILES" ||
  die "Archiwum backupu scratch jest nieprawidłowe"
tar --extract --gzip --file "$archive" --directory "$restore_directory" \
  --no-same-owner --no-same-permissions --numeric-owner >/dev/null 2>&1 || die "Nie można rozpakować backupu scratch"
restore_drill_validate_signature "$restore_directory" "$BACKUP_SIGNING_KEY" >/dev/null 2>&1 ||
  die "Podpis backupu scratch jest nieprawidłowy"
restore_drill_validate_scratch_full_payload "$restore_directory" || die "Payload backupu scratch jest nieprawidłowy"
restore_drill_validate_scratch_full_manifest "$restore_directory" "$RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS" ||
  die "Manifest backupu scratch jest nieprawidłowy"
restore_drill_validate_migration_history "$restore_directory" "$RESTORE_DRILL_MAX_ARCHIVE_FILES" ||
  die "Historia migracji backupu scratch jest nieprawidłowa"

install -m 0400 "$restore_directory/database.dump" "$PAYLOAD_DIRECTORY/database.dump" ||
  die "Nie można opublikować zweryfikowanego dumpu"
restore_drill_write_verification_expectations "$restore_directory" "$PAYLOAD_DIRECTORY" || {
  rm -f -- "$PAYLOAD_DIRECTORY/database.dump"
  die "Nie można zapisać oczekiwań weryfikacji payloadu"
}
restore_drill_write_payload_marker "$PAYLOAD_DIRECTORY" "$RUN_ID" "$PAYLOAD_DIRECTORY/database.dump" "$archive_key" || {
  rm -f -- "$PAYLOAD_DIRECTORY/database.dump" "$PAYLOAD_DIRECTORY/verification-expectations.json"
  die "Nie można zapisać markera integralności payloadu"
}
