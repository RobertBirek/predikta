#!/usr/bin/env bash
# Uruchamiany przez zadanie produkcyjne po pozytywnym CI dla wskazanego SHA.
set -euo pipefail
cd "$(dirname "$0")/../.."
sha=${1:?Podaj pełny SHA}
[[ "$sha" =~ ^[0-9a-f]{40}$ && $(git rev-parse HEAD) == "$sha" ]]
[[ -z $(git status --porcelain --untracked-files=all) ]]
exec 9>"$(git rev-parse --git-path predikta-release.lock)"
flock -n 9
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
git archive "$sha" | tar -xf - -C "$scratch"
export ADMINCORE_GIT_SHA="$sha"
export ADMINCORE_WEB_IMAGE="predikta-web:$sha" ADMINCORE_API_IMAGE="predikta-api:$sha" ADMINCORE_FUNCTIONS_IMAGE="predikta-functions:$sha"
compose=(docker compose --env-file "$PWD/deploy/.env" -f "$PWD/deploy/compose.yaml")
build=(docker compose --env-file "$PWD/deploy/.env" -f "$scratch/deploy/compose.yaml")
if [[ -f deploy/compose.override.yaml ]]; then
  # Lokalne parametry uruchomienia jak w apply-migrations i smoke-test.
  compose+=(-f "$PWD/deploy/compose.override.yaml")
fi
"${build[@]}" build admincore-web admincore-api functions
docker run --rm --network none --entrypoint test "$ADMINCORE_API_IMAGE" -r /app/backup-health.sh
mkdir -p .runtime/releases
manifest=".runtime/releases/$sha-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}"
{
  echo "$sha"
  docker image inspect --format '{{.Id}} {{json .RepoTags}}' "$ADMINCORE_WEB_IMAGE" "$ADMINCORE_API_IMAGE" "$ADMINCORE_FUNCTIONS_IMAGE"
  sha256sum supabase/migrations/*.sql
  if [[ -f deploy/compose.override.yaml ]]; then sha256sum deploy/compose.override.yaml; fi
} >"$manifest.candidate"
[[ $(git rev-parse HEAD) == "$sha" && -z $(git status --porcelain --untracked-files=all) ]]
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
for service in admincore-api admincore-web functions; do
  case $service in
    admincore-api) ref=$ADMINCORE_API_IMAGE ;;
    admincore-web) ref=$ADMINCORE_WEB_IMAGE ;;
    functions) ref=$ADMINCORE_FUNCTIONS_IMAGE ;;
  esac
  [[ $(docker inspect --format '{{.Image}}' "$("${compose[@]}" ps -q "$service")") == "$(docker image inspect --format '{{.Id}}' "$ref")" ]]
done
bash deploy/scripts/smoke-test.sh
mv "$manifest.candidate" "$manifest.verified"
