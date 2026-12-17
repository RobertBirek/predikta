#!/usr/bin/env bash
# Uruchamiany przez zadanie produkcyjne po pozytywnym CI dla wskazanego SHA.
set -euo pipefail
cd "$(dirname "$0")/../.."
sha=${1:?Podaj pełny SHA}
[[ "$sha" =~ ^[0-9a-f]{40}$ && $(git rev-parse HEAD) == "$sha" ]]
umask 077
changes=$(git status --porcelain --untracked-files=all -- . ':(exclude)docs/**' ':(exclude).opencode/**' ':(exclude).superpowers/**' ':(exclude)opencode.json' ':(exclude)AGENTS.md')
[[ -z "$changes" ]]
lock=$(git rev-parse --git-path predikta-release.lock)
if [[ ! /dev/fd/9 -ef "$lock" ]]; then exec 9>"$lock"; fi
flock -n 9
# Zmiany narzędzi hosta nie wymagają migracji ani wymiany działających obrazów.
# Porównuj z faktyczną wersją aplikacji, również po kolejnych wydaniach narzędzi.
ops_only() {
  git diff --quiet "$1" "$2" -- . \
    ':(exclude).github/workflows/ci.yml' ':(exclude)src/test/**' \
    ':(exclude)scripts/test-ci-root-owned.sh' ':(exclude)scripts/test-operations.py' \
    ':(exclude)scripts/draw-repair/compare-history.py' ':(exclude)docs/**' \
    ':(exclude)deploy/scripts/release-verified.sh' ':(exclude)deploy/scripts/check-stack-health.sh' \
    ':(exclude)deploy/scripts/lib/draw_watch.py' ':(exclude)deploy/scripts/backup-cron.sh' \
    ':(exclude)deploy/scripts/sync-draws-cron.sh' ':(exclude)deploy/scripts/s3-backup-sync.mjs' \
    ':(exclude)deploy/scripts/lib/backup_retention.py' ':(exclude)deploy/scripts/lib/restore-drill-bundle.manifest.json'
}
compose=(docker compose --env-file "$PWD/deploy/.env" -f "$PWD/deploy/compose.yaml")
if [[ -f deploy/compose.override.yaml ]]; then
  compose+=(-f "$PWD/deploy/compose.override.yaml")
fi
mkdir -p .runtime/releases
manifest=".runtime/releases/$sha-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}"
active=$(sed -n 's/^ADMINCORE_GIT_SHA=//p' deploy/.env)
[[ "$active" =~ ^[0-9a-f]{40}$ ]]
git merge-base --is-ancestor "$active" "$sha"
services=(admincore-web admincore-api functions backup-nightly draws-sync-day draws-sync-eve draws-sync-fast draws-sync-nightly)
verify_images() {
  local revision=$1 evidence=$2 service name ref image cid
  for service in "${services[@]}"; do
    case $service in
      admincore-web) name=web ;;
      functions) name=functions ;;
      *) name=api ;;
    esac
    ref="predikta-$name:$revision"
    image=$(docker image inspect --format '{{.Id}}' "$ref")
    cid=$("${compose[@]}" ps -q "$service")
    [[ $(docker inspect --format '{{.State.Running}} {{.Image}} {{.Config.Image}}' "$cid") == "true $image $ref" ]]
    grep -F "$ref" "$evidence" | grep -q "^$image "
  done
}
if ops_only "$active" "$sha"; then
  evidence=$(find .runtime/releases -maxdepth 1 -type f -name "$active-*.verified" | sort | tail -1)
  [[ -n "$evidence" && $(head -1 "$evidence") == "$active" ]]
  verify_images "$active" "$evidence"
  node deploy/scripts/lib/restore-drill-bundle-verify.mjs
  bash deploy/scripts/smoke-test.sh
  printf 'operations=%s\napplication=%s\n' "$sha" "$active" > "$manifest.ops-verified"
  echo "Zweryfikowano narzędzia $sha i działającą aplikację $active"
  exit 0
else
  [[ $? == 1 ]] || exit 1
fi
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
(umask 022; git archive "$sha" | tar -xf - -C "$scratch")
export ADMINCORE_GIT_SHA="$sha"
export ADMINCORE_WEB_IMAGE="predikta-web:$sha" ADMINCORE_API_IMAGE="predikta-api:$sha" ADMINCORE_FUNCTIONS_IMAGE="predikta-functions:$sha"
build=(docker compose --env-file "$PWD/deploy/.env" -f "$scratch/deploy/compose.yaml")
"${build[@]}" build admincore-web admincore-api functions
docker run --rm --network none --entrypoint test "$ADMINCORE_API_IMAGE" -r /app/backup-health.sh
{
  echo "$sha"
  docker image inspect --format '{{.Id}} {{json .RepoTags}}' "$ADMINCORE_WEB_IMAGE" "$ADMINCORE_API_IMAGE" "$ADMINCORE_FUNCTIONS_IMAGE"
  sha256sum supabase/migrations/*.sql
  if [[ -f deploy/compose.override.yaml ]]; then sha256sum deploy/compose.override.yaml; fi
} >"$manifest.candidate"
[[ $(git rev-parse HEAD) == "$sha" ]]
changes=$(git status --porcelain --untracked-files=all -- . ':(exclude)docs/**' ':(exclude).opencode/**' ':(exclude).superpowers/**' ':(exclude)opencode.json' ':(exclude)AGENTS.md')
[[ -z "$changes" ]]
diff -qr supabase/migrations "$scratch/supabase/migrations"
# Zachowaj identyfikatory poprzednich obrazów przed zmianą.
for service in admincore-api admincore-web functions; do
  cid=$("${compose[@]}" ps -q "$service")
  if [[ -n "$cid" ]]; then
    echo "$service $(docker inspect --format '{{.Image}}' "$cid")" >>"$manifest.previous"
  fi
done
bash deploy/scripts/apply-migrations.sh
"${compose[@]}" up -d --no-build --pull never --wait
verify_images "$sha" "$manifest.candidate"
bash deploy/scripts/smoke-test.sh
# Przy następnym wywołaniu Compose użyj dokładnie sprawdzonych obrazów.
python3 - "$sha" <<'PY'
import os, pathlib, re, sys, tempfile
path = pathlib.Path('deploy/.env')
if path.is_symlink() or not path.is_file():
    raise SystemExit('Nieprawidłowy plik konfiguracji')
data = path.read_bytes()
for key in ('ADMINCORE_GIT_SHA','ADMINCORE_WEB_IMAGE','ADMINCORE_API_IMAGE','ADMINCORE_FUNCTIONS_IMAGE'):
    value = os.environ[key]
    if not value.endswith(sys.argv[1]):
        raise SystemExit('Błędna rewizja')
    data, count = re.subn(rb'^'+key.encode()+rb'=.*$', (key+'='+value).encode(), data, flags=re.M)
    if count != 1:
        raise SystemExit('Nieprawidłowa liczba wpisów '+key)
with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
    try:
        meta = path.stat()
        os.fchown(out.fileno(), meta.st_uid, meta.st_gid)
        out.write(data)
        out.flush()
        os.fsync(out.fileno())
        os.replace(out.name, path)
    finally:
        pathlib.Path(out.name).unlink(missing_ok=True)
PY
mv "$manifest.candidate" "$manifest.verified"
