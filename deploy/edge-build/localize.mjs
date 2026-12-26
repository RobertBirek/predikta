import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const bundles = new Map([
  ['https://deno.land/x/jose@v4.14.4/index.ts', 'jose'],
  ['https://deno.land/x/zod@v3.23.8/mod.ts', 'zod'],
  ['https://deno.land/std@0.168.0/http/server.ts', 'http168'],
  ['https://deno.land/std@0.224.0/http/server.ts', 'http224'],
  ['https://esm.sh/@supabase/supabase-js@2.49.1', 'supabase'],
]);
const used = new Set();
for (const name of readdirSync('functions', { recursive: true })) {
  if (!name.endsWith('.ts')) continue;
  const file = join('functions', name);
  const input = readFileSync(file, 'utf8');
  const output = input.replace(/(\bfrom\s+)(['"])(https:\/\/[^'"]+)\2/g, (_, prefix, quote, url) => {
    const bundle = bundles.get(url);
    if (!bundle) throw new Error('Unpinned Edge dependency in ' + name);
    used.add(bundle);
    const path = relative(dirname(file), 'functions/_shared/vendor/' + bundle + '.js');
    return prefix + quote + (path.startsWith('.') ? path : './' + path) + quote;
  });
  if (input !== output) writeFileSync(file, output);
}
if (used.size !== bundles.size) throw new Error('Edge import list changed');
