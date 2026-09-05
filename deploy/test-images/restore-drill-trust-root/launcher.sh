set -euo pipefail

[ "$#" -eq 1 ] || exit 64
case "$1" in
  --confirm-scratch|--recover-scratch) ;;
  *) exit 64 ;;
esac

exec /usr/local/libexec/restore-drill-trust-root/bash -p /fixture/deploy/scripts/run-restore-drill.sh "$1" \
  > /case/.restore-drill-stdout \
  2> /case/.restore-drill-stderr
