# AGENTS.md

## Repo Map
- Work in `/opt/admincore/app`.
- `deploy/` is the source of truth for the Docker Compose stack and ops scripts.
- `src/` is the Vite/React app, `server/` is the in-process bootstrap/backup/migration API, and `supabase/migrations/` is the SQL migration source of truth.
- The project is fully self-hosted (Docker Compose + self-hosted Supabase); do not assume Supabase Cloud or Lovable Cloud behavior.
- For auth, bootstrap, backups, migrations, and settings, start with `README.md`, `DEPLOYMENT.md`, `SECURITY.md`, `DB_SCHEMA.md`, `API.md`, and `docs/ops/*`; if they conflict with scripts or CI, trust the executable sources.

## Commands
- Use `npm ci --legacy-peer-deps` for a clean install; that matches CI.
- `npm run dev` starts Vite with `node --env-file=.env`; the dev server also mounts `server/api/router.ts` as `/api/*`.
- `npm run dev:stack` starts the compose stack from `deploy/`.
- After the stack is up, run `deploy/scripts/apply-migrations.sh`, then `deploy/scripts/smoke-test.sh`.
- Main verification: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.
- E2E smoke: `npm run test:e2e:smoke`; `playwright.config.ts` defaults `E2E_BASE_URL` to `https://admincore.birek.online`.
- Focused runs: `npm run test -- <file-or-pattern>` and `npm run lint -- <file-or-pattern>`.

## Runtime Gotchas
- Fresh stack setup needs `cp deploy/.env.example deploy/.env` and `./deploy/scripts/generate-secrets.sh` before `docker compose --env-file .env up -d --build`.
- `VITE_SUPABASE_URL` must be browser-reachable; the deploy stack is built around `*.localhost` hostnames, not plain `localhost`, for bootstrap/backup/migration flows.
- Local backup/restore from `npm run dev` needs `BACKUP_PG_DSN`; the compose stack publishes Postgres on `127.0.0.1:15433` by default.
- `src/main.tsx` fetches `/api/bootstrap/status` on startup and configures the Supabase client from runtime connection data when available, then falls back to env config.
- Keep `SUPABASE_SERVICE_ROLE_KEY` server-only; never expose it to frontend or Vite build code.

## Testing
- Vitest runs in `jsdom` with `src/test/setup.ts`; tests live under `src/**/*.{test,spec}.{ts,tsx}`.
- `deploy/scripts/apply-migrations.sh` applies SQL files from `supabase/migrations/` in filename order and records applied versions in `supabase_migrations.schema_migrations`.
- `deploy/scripts/smoke-test.sh` checks the frontend, `/api/bootstrap/status`, and Supabase auth/rest health.

## Safety
- Do not weaken protections around the last `super_admin`, disabled auth providers, audit logging, or destructive backup/restore flows.
- Avoid broad UI/layout/routing changes unless the task explicitly asks for them; many routes and settings screens are treated as stable surfaces.
