# AGENTS.md

## Scope
- Work in `/opt/admincore/app`. The parent `/opt/admincore` is deploy/archive context, not the app repo.
- This stack is fully self-hosted: Vite SPA + in-process Node API + self-hosted Supabase in `deploy/`. Do not assume Supabase Cloud behavior.
- Trust executable sources over prose: `package.json`, `vite.config.ts`, `deploy/scripts/*`, `.github/workflows/ci.yml`.

## Repo Map
- `src/` is the frontend SPA. `src/main.tsx` calls `/api/bootstrap/status` before rendering and swaps the Supabase client to runtime bootstrap config when available.
- `server/` is the Node API mounted into Vite dev via `server/api/router.ts`; `/api/*` is not mocked in dev.
- `deploy/` is the source of truth for Compose, env templates, and operational scripts.
- `supabase/migrations/` is the SQL schema source of truth; `deploy/scripts/apply-migrations.sh` applies files in sorted filename order and records them in `supabase_migrations.schema_migrations`.

## Commands
- Install like CI: `npm ci --legacy-peer-deps`.
- Dev app: `npm run dev`.
- Public preview dev: `DEV_PUBLIC_HOST=test.admincore.birek.online DEV_PORT=8090 npm run dev` (nasłuchuje na `172.22.0.1:8090`, dostępny tylko przez npmplus).
- Local stack: `npm run dev:stack` or `docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --build`.
- Fresh stack setup requires `cp deploy/.env.example deploy/.env` and `./deploy/scripts/generate-secrets.sh` first.
- After the stack is up, run `deploy/scripts/apply-migrations.sh`, then `deploy/scripts/smoke-test.sh`.
- Main verification order matches CI: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.
- Focused checks: `npm run test -- src/...file.test.ts` and `npm run lint -- src/...`; E2E smoke is `npm run test:e2e:smoke`.

## Test / Preview Instance
- Publiczny preview: `https://test.admincore.birek.online`
- Uruchamianie: `DEV_PUBLIC_HOST=test.admincore.birek.online DEV_PORT=8090 npm run dev` w katalogu `app/`
- Server binduje się do `172.22.0.1:8090` (gateway sieci Docker `proxy`)
- Nginx Proxy Manager host 35 proxy_pass → `172.22.0.1:8090`
- Logi: `.runtime/dev-server.log`

## Wiring Gotchas
- `VITE_SUPABASE_URL` must be browser-reachable. The local deploy flow expects `*.localhost` hostnames, not plain `localhost`, so the browser and Dockerized API can reach the same services.
- Local backup/restore from `npm run dev` needs `BACKUP_PG_DSN`; the Compose stack exposes Postgres on `127.0.0.1:15433` by default.
- `playwright.config.ts` defaults `E2E_BASE_URL` to `https://admincore.birek.online`; override it explicitly for local E2E.
- `src/features/routing/route-config.ts` is the source of truth for route labels, breadcrumbs, icons, permissions, and module keys.
- Plugin modules are gated in two places: runtime state in `system_modules` and build-time CSV env `VITE_DISABLED_MODULES` in `src/config/modules.ts`. New plugins need all three pieces: migration row, `moduleKey` route wiring, and `PLUGIN_MODULE_KEYS` entry.

## Safety
- Keep `SUPABASE_SERVICE_ROLE_KEY` and other secrets server-only. Do not surface them through Vite envs or client code.
- Preserve security invariants called out in `SECURITY.md`: last `super_admin`, at least one login method, admin access during maintenance mode, and backend validation for critical actions.
- Audit writes are trusted-path only. Prefer existing backend/DB audit flows; do not add direct client inserts into `audit_logs`.
