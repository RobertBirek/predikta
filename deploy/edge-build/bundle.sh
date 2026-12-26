#!/bin/bash
# Deno 2.7.14. Run in an empty staging directory, without project credentials.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "${1:?output directory required}"
cd "$1"
cp "$here/deno.lock" ./deno.lock
mkdir -p js
bundle() {
  printf 'export * from "%s";\n' "$2" > "$1.ts"
  DENO_DIR="$PWD/cache" DENO_NO_UPDATE_CHECK=1 DENO_NO_PROMPT=1 \
    deno bundle --allow-import=deno.land,esm.sh --no-config --lock=deno.lock \
      --frozen --no-check --platform="${3:-deno}" "$1.ts" -o "js/$1.js"
}
bundle jose https://deno.land/x/jose@v4.14.4/index.ts
bundle zod https://deno.land/x/zod@v3.23.8/mod.ts
bundle http168 https://deno.land/std@0.168.0/http/server.ts
bundle http224 https://deno.land/std@0.224.0/http/server.ts
# The denonext variant imports node: modules and makes the worker resolve @types/node.
bundle supabase 'https://esm.sh/@supabase/supabase-js@2.49.1?target=es2022&bundle' browser
cd js
sha256sum -c "$here/vendor.sha256"
