#!/usr/bin/env bash
# These tests need root-owned files and ancestors. No host socket or network in this container.
set -euo pipefail

pattern='root-owned:'
image=node:22-bookworm@sha256:a9d1a8d55c021ed343f07bf360b214da01a663c00e1ea1ab925e64b296611a31
compose=$(docker info --format '{{range .ClientInfo.Plugins}}{{if eq .Name "compose"}}{{.Path}}{{end}}{{end}}')
test -x "$compose"
docker pull "$image"
git -c tar.umask=0022 archive HEAD | docker run --rm -i --network=none --cap-drop=ALL --cap-add=CHOWN --cap-add=SETUID --cap-add=SETGID \
  --security-opt=no-new-privileges --pids-limit=256 --memory=2g \
  -v "$PWD/node_modules:/deps:ro" -v "$(command -v docker):/usr/bin/docker:ro" \
  -v "$compose:/usr/libexec/docker/cli-plugins/docker-compose:ro" \
  -w /opt/predikta -e CI=true -e PATTERN="$pattern" "$image" bash -euc '
    umask 022
    ln -s /usr/local/bin/node /usr/bin/node
    tar --no-same-owner -xf -
    cp -R --no-preserve=ownership /deps node_modules
    npm run test -- src/test/backupOpsScripts.test.ts -t "$PATTERN" --maxWorkers=1
  '
