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
python3 -IBS deploy/scripts/lib/compose_release_guard.py
compose=(docker compose --env-file "$PWD/deploy/.env" -f "$PWD/deploy/compose.yaml")
if [[ -f deploy/compose.override.yaml ]]; then
  compose+=(-f "$PWD/deploy/compose.override.yaml")
fi
mkdir -p .runtime/releases
publisher=(python3 -B deploy/scripts/lib/web_release.py)
api_publisher=(python3 -B deploy/scripts/lib/api_release.py)
"${api_publisher[@]}" recover "${compose[@]}"
"${publisher[@]}" recover
manifest=".runtime/releases/$sha-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}"
active=$(sed -n 's/^ADMINCORE_GIT_SHA=//p' deploy/.env)
[[ "$active" =~ ^[0-9a-f]{40}$ ]]
git merge-base --is-ancestor "$active" "$sha"
web_ref=$(sed -n 's/^ADMINCORE_WEB_IMAGE=//p' deploy/.env)
[[ "$web_ref" =~ ^predikta-web:([0-9a-f]{40})$ ]]
web=${BASH_REMATCH[1]}
git merge-base --is-ancestor "$web" "$sha"
[[ $(sed -n 's/^ADMINCORE_API_IMAGE=//p' deploy/.env) == "predikta-api:$active" ]]
functions_ref=$(sed -n 's/^ADMINCORE_FUNCTIONS_IMAGE=//p' deploy/.env)
[[ "$functions_ref" =~ ^predikta-functions:([0-9a-f]{40})$ ]]
# Funkcje i procesy cykliczne pozostają przy obrazach ostatniego pełnego wydania.
workers=${BASH_REMATCH[1]}
git merge-base --is-ancestor "$workers" "$active"
git merge-base --is-ancestor "$workers" "$web"
latest=$web
if ! git merge-base --is-ancestor "$active" "$web"; then
  git merge-base --is-ancestor "$web" "$active"
  latest=$active
fi

proof_for() {
  local proof
  proof=$(find .runtime/releases -maxdepth 1 -type f -name "$1-*.verified" | sort | tail -1)
  [[ -n "$proof" && $(head -1 "$proof") == "$1" ]] || return 1
  echo "$proof"
}

services=(admincore-web admincore-api functions backup-nightly draws-sync-day draws-sync-eve draws-sync-fast draws-sync-nightly)
verify_images() {
  local revision=$1 evidence=$2 frontend=${3:-$1} service ref image cid proof
  local worker_proof=$evidence web_proof=$evidence worker_revision=$revision
  if [[ $evidence == *.verified ]]; then
    worker_proof=$(proof_for "$workers")
    worker_revision=$workers
    web_proof=$(proof_for "$frontend")
  fi
  for service in "${services[@]}"; do
    proof=$worker_proof
    case $service in
      admincore-web) ref="predikta-web:$frontend"; proof=$web_proof ;;
      admincore-api) ref="predikta-api:$revision"; proof=$evidence ;;
      functions) ref="predikta-functions:$worker_revision" ;;
      *) ref="predikta-api:$worker_revision" ;;
    esac
    image=$(docker image inspect --format '{{.Id}}' "$ref")
    cid=$("${compose[@]}" ps -q "$service")
    grep -F "$ref" "$proof" | grep -q "^$image "
    if [[ $service == admincore-web && $evidence == *.verified ]]; then
      [[ $(docker inspect --format '{{.Name}}' "$cid") == /predikta-admincore-web-1 ]]
      "${publisher[@]}" verify "$ref" "$image" "$proof"
      continue
    fi
    [[ $(docker inspect --format '{{.State.Running}} {{.Image}} {{.Config.Image}}' "$cid") == "true $image $ref" ]]
  done
}
mode=$("${publisher[@]}" scope "$latest" "$sha")
[[ $mode =~ ^(ops|web|api|app|expand-api|expand-app|full)$ ]]
echo "Tryb wydania: $mode"
if [[ $mode != full ]]; then
  evidence=$(proof_for "$active")
  verify_images "$active" "$evidence" "$web"
  node deploy/scripts/lib/restore-drill-bundle-verify.mjs
  api_action=("$mode")
  if [[ $mode == expand-* ]]; then
    api_action+=("$evidence")
    mode=${mode#expand-}
  else
    python3 -B deploy/scripts/lib/expand_release.py check "$evidence" "${compose[@]}"
  fi
fi
if [[ $mode == ops ]]; then
  bash deploy/scripts/smoke-test.sh
  printf 'operations=%s\napplication=%s\nweb=%s\n' "$sha" "$active" "$web" > "$manifest.ops-verified"
  exit 0
fi
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
(umask 022; git archive "$sha" | tar -xf - -C "$scratch")
build=(docker compose --env-file "$PWD/deploy/.env" -f "$scratch/deploy/compose.yaml")
api_image="predikta-api:$active"
web_image=$web_ref
if [[ $mode == api || $mode == app ]]; then
  api_image="predikta-api:$sha"
  ADMINCORE_API_IMAGE="$api_image" "${build[@]}" build admincore-api
  old_api_id=$(docker image inspect -f '{{.Id}}' "predikta-api:$active")
  api_id=$(docker image inspect -f '{{.Id}}' "$api_image")
  # Historia w obrazie API musi odpowiadać plikom używanym przez migrator i backup.
  (cd "$scratch"; sha256sum supabase/migrations/*.sql) > "$scratch/schema.sha256"
  docker run --rm -i --network none --read-only --cap-drop ALL --entrypoint sha256sum "$api_id" \
    --quiet -c - < "$scratch/schema.sha256"
  # Zadania działają na poprzednim obrazie. Współdzielone narzędzia muszą pozostać identyczne.
  for id in "$old_api_id" "$api_id"; do
    docker run --rm --network none --read-only --cap-drop ALL --entrypoint sha256sum "$id" \
      /app/backup-archive-crypto.js /app/backup-health.sh > "$scratch/${id}.sha256"
  done
  cmp "$scratch/$old_api_id.sha256" "$scratch/$api_id.sha256"
fi
if [[ $mode == web || $mode == app ]]; then
  web_image="predikta-web:$sha"
  web_proof=$(proof_for "$web")
  old_web_id=$(docker image inspect -f '{{.Id}}' "$web_ref")
  [[ ! -e "$scratch/previous-assets" ]]
  mkdir -m 755 "$scratch/previous-assets"
  docker run --rm --network none --read-only --cap-drop ALL --entrypoint sh "$old_web_id" -ec '
    cd /usr/share/nginx/html
    if test -f /opt/web-assets.txt; then tar -cf - -T /opt/web-assets.txt; else tar -cf - assets; fi
  ' | (umask 022; tar -xf - --strip-components=1 --no-same-owner -C "$scratch/previous-assets")
  ADMINCORE_WEB_IMAGE="$web_image" "${build[@]}" build admincore-web
  web_id=$(docker image inspect -f '{{.Id}}' "$web_image")
  web_args=("$web_ref" "$web_image" "$old_web_id" "$web_id" "$web_proof")
fi
if [[ $mode != full ]]; then
  # Jeden manifest i jeden punkt zatwierdzenia. Błąd nigdy nie uruchamia pełnego up.
  [[ $(git rev-parse HEAD) == "$sha" ]]
  verify_images "$active" "$evidence" "$web"
  diff -qr supabase/migrations "$scratch/supabase/migrations"
  {
    if [[ $mode != api ]]; then
      printf 'admincore-web %s %s\n' "$old_web_id" "$web_ref"
      [[ $(docker image inspect -f '{{.Id}}' "$web_image") == "$web_id" ]]
    fi
    if [[ $mode != web ]]; then
      printf 'admincore-api %s predikta-api:%s\n' "$old_api_id" "$active"
      [[ $(docker image inspect -f '{{.Id}}' "$api_image") == "$api_id" ]]
      api_args=("$active" "$sha" "$old_api_id" "$api_id" "$manifest")
    fi
  } > "$manifest.previous"
  {
    echo "$sha"
    docker image inspect --format '{{.Id}} {{json .RepoTags}}' "$web_image" "$api_image" "$functions_ref"
    sha256sum supabase/migrations/*.sql
    if [[ -f deploy/compose.override.yaml ]]; then sha256sum deploy/compose.override.yaml; fi
  } > "$manifest.candidate"
  case $mode in
    web) "${publisher[@]}" release "$active" "${web_args[@]}" "$manifest" ;;
    api) "${api_publisher[@]}" "${api_action[@]}" "${api_args[@]}" "${compose[@]}" ;;
    app) "${api_publisher[@]}" "${api_action[@]}" "${api_args[@]}" "${web_args[@]}" "${compose[@]}" ;;
  esac
  echo "Zweryfikowano API ${api_image#*:}, WWW ${web_image#*:}"
  exit 0
fi
export ADMINCORE_WEB_IMAGE="predikta-web:$sha"
export ADMINCORE_GIT_SHA="$sha"
export ADMINCORE_API_IMAGE="predikta-api:$sha" ADMINCORE_FUNCTIONS_IMAGE="predikta-functions:$sha"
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
