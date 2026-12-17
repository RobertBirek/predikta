set -euo pipefail

readonly TRUST_ROOT=/usr/local/libexec/restore-drill-trust-root

die() {
  printf '%s\n' 'invalid restore drill trust-root harness configuration' >&2
  exit 64
}

# These paths are copied into the released image, so bind-mounted test tools cannot run privileged.
cp() { "$TRUST_ROOT/cp" "$@"; }
chown() { "$TRUST_ROOT/chown" "$@"; }
chmod() { "$TRUST_ROOT/chmod" "$@"; }

[ "$#" -eq 0 ] || die
[[ "${TEST_UID:-}" =~ ^[1-9][0-9]*$ ]] || die
[[ "${TEST_GID:-}" =~ ^[1-9][0-9]*$ ]] || die
case "${WRAPPER_ARGS:-}" in
  --confirm-scratch|--recover-scratch) ;;
  *) die ;;
esac
[ -d /source ] && [ -d /fixture ] && [ -d /case ] || die

# The untrusted source is only copied and ownership-normalized while privileged.
cp -r --no-preserve=mode,ownership /source/. /fixture
chown -R root:root /fixture
chmod -R go-w /fixture

launcher_environment=(
  -i
  PATH=/usr/sbin:/usr/bin:/sbin:/bin
  HOME=/nonexistent
  LC_ALL=C
  LANG=C
  TZ=UTC
  RESTORE_DRILL_ENABLED="${RESTORE_DRILL_ENABLED:-true}"
  RESTORE_DRILL_ONCE=true
  TEST_UID="$TEST_UID"
)
if [ -n "${COMPOSE_PROJECT_NAME:-}" ]; then
  launcher_environment+=("COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME}")
fi

exec "$TRUST_ROOT/setpriv" --reuid="$TEST_UID" --regid="$TEST_GID" --clear-groups \
  "$TRUST_ROOT/env" "${launcher_environment[@]}" "$TRUST_ROOT/bash" -p "$TRUST_ROOT/launcher.sh" "$WRAPPER_ARGS"
