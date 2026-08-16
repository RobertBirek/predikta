# Instrukcje agentów Predikta

## Language

- Always respond in Polish.

## Scope

- Predikta jest produktem. Repo zawiera self-hosted admin foundation oraz moduły domenowe budowane na nim.
- The repo root is the working directory. No separate `app/` subfolder.
- Trust executable sources over prose: `package.json`, `vite.config.ts`, `vitest.config.ts`, `deploy/compose.yaml`, `deploy/scripts/*`.

## Product Framing

- Predikta jest produktem; odziedziczony admin foundation nie jest główną tożsamością repo.
- Nowe obszary biznesowe projektujemy jako `domains/<domain-key>`.
- Pierwszy zatwierdzony klucz domeny to `draws`.
- Nie używamy logo, kolorystyki ani identyfikacji wizualnej operatorów.
- Nazwy własne gier (Lotto, Eurojackpot, Mini Lotto itp.) są dozwolone w treści informacyjnej i UI na podstawie art. 156 p.w.p. (uczciwy użytek). Użytkownicy muszą wiedzieć, czego dotyczą dane.
- `LEGAL_COMPLIANCE.md` — pełne reguły użycia znaków towarowych (§2).

## Architecture

- `src/` — frontend SPA. `src/main.tsx` calls `/api/bootstrap/status` before rendering, swapping the Supabase client to runtime bootstrap config when available.
- `server/` — Node API. In dev, mounted into Vite via `server/api/router.ts` (`/api/*` is real, never mocked). In Docker, runs standalone via `server/api-server.ts` on `API_PORT` (default 8787).
  - API modules: `bootstrap`, `auth`, `backups`, `migrations`, `payments`, `api-keys`, `security`, `health`, `domains/draws` — each in `server/<name>/router.ts`.
- `deploy/` — source of truth for Compose stack, env templates, and operational scripts.
- `supabase/migrations/` — SQL schema. `deploy/scripts/apply-migrations.sh` applies files in sorted filename order, tracking them in `supabase_migrations.schema_migrations`.
- `src/features/domains/draws/` — domain logic: `types.ts`, `hooks.ts`, `utils.ts`, `stats.ts`.
- `src/pages/draws/` — user pages (22 pliki `Draws<X>Page.tsx`): Dashboard, Games, GameDetails, History, Winnings, Statistics, Generator, AI, MyPlays, Favorites, Tickets, Catalog, Locations, CheckNumbers, Compare, MillionaireSim, AiVsRandom, Dream, AnalyticsLab, Import, Journal, Sync.
- `src/pages/admin/draws/` — admin pages: Settings.
- `src/components/draws/` — shared components: AgeGate, ComplianceFooter, DrawReplay, JackpotMeter, NumberHeatmap, ShareCard, DrawsRouteGuard.

## Commands

- Install: `npm ci --legacy-peer-deps` (matches Docker build in `Dockerfile.web`).
- Dev: `npm run dev` (Vite + in-process API, port 8080 or `DEV_PORT`).
- Local stack: `npm run dev:stack` (or `docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --build`).
- Fresh stack setup: `cp deploy/.env.example deploy/.env` → `./deploy/scripts/generate-secrets.sh` → `npm run dev:stack` → `deploy/scripts/apply-migrations.sh` → `deploy/scripts/smoke-test.sh`.
- Verification (this order): `npm run typecheck` → `npm run lint` → `npm run test` → `npm run build`.
  - `typecheck` = `tsc -b` — builduje (bez emisji) wszystkie 4 projekty z `references` (app, node, server, e2e). UWAGA: `tsc --noEmit` na korzeniowym tsconfig NIE sprawdza referencji (typecheckuje 0 plików).
  - `lint` = `eslint .` (flat config at `eslint.config.js`).
  - `test` = `vitest run` (jsdom, globals enabled, setup at `src/test/setup.ts`).
- Focused: `npm run test -- src/path/file.test.ts`, `npm run lint -- src/...`.
- E2E: `npm run test:e2e` (requires `E2E_BASE_URL` env — throws if missing). Smoke only: `npm run test:e2e:smoke`.

## Conventions

- Path alias `@/` → `./src/` (configured in `vite.config.ts`, `tsconfig.app.json`, `vitest.config.ts`).
- shadcn/ui components in `src/components/ui/` — excluded from coverage, `react-refresh/only-export-components` lint rule off.
- Dark mode: Tailwind `class` strategy with HSL CSS variables, `next-themes` provider.
- Forms: `react-hook-form` + `zod` (`@hookform/resolvers`).
- Routing: `react-router-dom`. `src/features/routing/route-config.ts` is the source of truth for route labels, breadcrumbs, icons, permissions, and module keys.
- `src/test/setup.ts` provides global mocks for `matchMedia` and `ResizeObserver` — add new DOM API mocks there.

## Plugin Modules

- Plugins are gated in two places: runtime toggle in `system_modules` table, and build-time CSV env `VITE_DISABLED_MODULES` (`src/config/modules.ts`).
- Adding a plugin requires: migration row in `system_modules`, key in `PLUGIN_MODULE_KEYS` array (`src/config/modules.ts`), and `moduleKey` wiring in `route-config.ts`.

## Dane draws — LOTTO OpenAPI i LottoAnalyzer

Dane wyników pochodzą z dwóch źródeł:

1. **LottoAnalyzer export** (`import/lotto-export/`) — full history do maja 2026: 1 298 211 wyników + 20 666 prize tiers dla 10 gier. Zaimportowano przez `import/import-lottoanalyzer.sh`.
2. **LOTTO OpenAPI** (`https://developers.lotto.pl`) — używany do syncu bieżących i brakujących dat.

### Zasięg danych

| Gra           | Wyniki   | Od   | Do (po sync) |
| ------------- | -------- | ---- | ------------ |
| Lotto         | ~6 300   | 1958 | bieżący      |
| Eurojackpot   | ~680     | 2017 | bieżący      |
| Mini Lotto    | ~7 400   | 1976 | bieżący      |
| Multi Multi   | ~12 400  | 2009 | bieżący      |
| Ekstra Pensja | ~3 700   | 2014 | bieżący      |
| Lotto Plus    | ~2 100   | 2012 | bieżący      |
| Ekstra Premia | ~2 500   | 2019 | bieżący      |
| Kaskada       | ~7 600   | 2016 | bieżący      |
| Keno          | ~675 000 | 2008 | bieżący      |
| Szybkie 600   | ~581 000 | 2020 | bieżący      |

### LOTTO API ograniczenia

- API NIE ma historii sprzed ~2008 (w zależności od gry). Lotto sięga 1958 tylko dzięki LottoAnalyzer export.
- `by-date-per-game` endpoint zwraca wyniki grupując je po `drawSystemId`. Lotto i LottoPlus dzielą ten sam `drawSystemId` — sync musi filtrować po `result.gameType`, inaczej LottoPlus nadpisuje Lotto.
- Endpointy: `by-date`, `by-date-per-game`, `last-results`, `generic-prizes`, `game-info`, `jackpot`, `highest-wins`.

### Sync

- `POST /api/draws/sync-current` — sync wszystkich gier z zadanego zakresu dat.
- `POST /api/draws/trigger-sync` — sync pojedynczej gry.
- `POST /api/draws/sync-prizes` — sync wygranych (prize tiers) dla gier.
- `POST /api/draws/sync-jackpots` — sync kumulacji i info o grze.
- `POST /api/draws/sync-highest-wins` — sync największych wygranych.
- `GET /api/draws/check-gaps` — detekcja luk (limit 1000 wierszy z Supabase REST).
- `GET /api/draws/sync-health` — status ostatnich sync-jobów.
- `deploy/compose.yaml` zawiera 4 usługi cron (`deploy/scripts/sync-draws-cron.sh`):

| Usługa               | Harmonogram      | Co robi                                                                       |
| -------------------- | ---------------- | ----------------------------------------------------------------------------- |
| `draws-sync-nightly` | 03:05 CET        | sync-current (7d lookback) + prizes + jackpots + highest-wins (wszystkie gry) |
| `draws-sync-day`     | 14:15 CET        | sync-current (1d lookback) — łapie Multi Multi + Kaskada (losowanie 14:00)    |
| `draws-sync-eve`     | 22:30 CET        | sync-current (1d lookback) — łapie 7 gier wieczornych (20-22:00)              |
| `draws-sync-fast`    | co 900s (15 min) | trigger-sync dla Keno + Szybkie 600                                           |

Skrypt wspiera zmienne:

- `DRAW_SYNC_INTERVAL_SECONDS` — tryb interwałowy (zamiast czasowego)
- `DRAW_SYNC_GAME_KEYS` — klucze gier do per-game trigger (np. `keno,szybkie_600`)
- `DRAW_SYNC_DO_PRIZES`, `DRAW_SYNC_DO_JACKPOTS`, `DRAW_SYNC_DO_HIGHEST_WINS` — flagi dodatkowych synców
- `DRAW_SYNC_CRON_TZ`, `DRAW_SYNC_CRON_LOOKBACK_DAYS` — strefa czasowa i okno wstecz

### Monitoring sync-jobów

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml exec db \
  psql -U postgres -d postgres -c "
    select job_type, status, records_created, records_updated, created_at, finished_at
    from draw_sync_jobs
    order by created_at desc
    limit 20;
  "
```

Skrót lokalny:

```bash
./deploy/scripts/monitor-draw-sync.sh
```

## Gotchas

- `VITE_SUPABASE_URL` must be browser-reachable. Local deploy uses `*.localhost` hostnames so both browser and Docker services can resolve them.
- `playwright.config.ts` requires `E2E_BASE_URL` env var — it does NOT have a default. Set it explicitly for any E2E run.
- Local backup/restore from `npm run dev` needs `BACKUP_PG_DSN`. Compose stack exposes Postgres on `127.0.0.1:15433` by default.
- Server rate limiting (`server/lib/rateLimit.ts`) degrades gracefully: if `claim_rate_limit` RPC is missing, requests proceed without limits rather than failing.
- CI: `.github/workflows/ci.yml` egzekwuje `typecheck → lint → test → build` (+ `npm audit`) na PR i push do `main`, a na `main` dodatkowo `deploy` na self-hosted runnerze. Lokalnie trzymaj się tej samej kolejności ręcznie.
- **`LOTTO_API_KEY` i `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`** muszą być w `.env` (root) dla `npm run dev` — pochodzą z `deploy/.env`.
- `root/.env` wymaga co najmniej: `LOTTO_API_KEY`, `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`.

## Safety

- `SUPABASE_SERVICE_ROLE_KEY` is server-only. Never surface through Vite envs or client code.
- Security invariants (see `SECURITY.md`): last `super_admin` protection, at least one login method, admin access during maintenance mode, backend validation for critical actions.
- `audit_logs` has no client INSERT policy. Audit entries come only through trusted paths: DB triggers (SECURITY DEFINER), `log_audit_event` RPC (authenticated role restricted to self-service actions), and backend/Edge Function inserts.
- `src/config/modules.ts` is the single source of truth for plugin module keys.
- `LEGAL_COMPLIANCE.md` is a mandatory source of truth for copy, domain-module structure, disclaimers, 18+, cookies, AI consent, and the ban on using operator brands.
