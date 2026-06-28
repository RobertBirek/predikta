# Deploy Predikta

Repo zawiera docelowy, wersjonowany template stacka Docker Compose dla Predikty (foundation: AdminCore).

## Szybki start

```bash
cp .env.example .env
./scripts/generate-secrets.sh
docker compose --env-file .env up -d --build
```

## Provisioning nowej instancji

V1 używa manifestu instancji i factory uruchamianego z checkoutu repo:

```bash
npm run instance:provision -- --manifest instances/example.instance.yaml
```

Factory:

- renderuje `deploy/.env` z manifestu,
- generuje sekrety,
- uruchamia compose z `compose.override.yaml`,
- aplikuje migracje,
- sprawdza bootstrap i smoke test.

Pełny runbook: `docs/ops/ADMINCORE_INSTANCE_VPS_RUNBOOK.md`

Domyślne URL-e lokalne:

- aplikacja: `http://admincore.localhost:8080`
- Supabase gateway: `http://supabase.localhost:8000`
- Studio: `http://127.0.0.1:3000` po włączeniu profilu `admin`

Uwaga: `VITE_SUPABASE_PUBLISHABLE_KEY` może być tym samym JWT co `ANON_KEY`, ale `SUPABASE_PUBLISHABLE_KEY` w warstwie Kong zostaw puste, jeśli nie używasz osobnych opaque API keys.

`admincore-api` korzysta z `SUPABASE_INTERNAL_URL=http://kong:8000` do wewnętrznych wywołań Supabase REST/Auth. Publiczny `VITE_SUPABASE_URL` nadal musi być osiągalny z przeglądarki.

Sekrety integracji płatności ustawiaj tylko w `.env`/runtime:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `BUYMEACOFFEE_WEBHOOK_SECRET`

Sekret integracji LOTTO OpenAPI ustawiaj tylko w `.env`/runtime:

- `LOTTO_API_KEY`

Automatyczny sync wyników działa przez 4 workery Compose korzystające z `deploy/scripts/sync-draws-cron.sh`:

- `draws-sync-nightly` - `03:05` CET, full sync: `sync-current` (7d) + `sync-prizes` + `sync-jackpots` + `sync-highest-wins`
- `draws-sync-day` - `14:15` CET, łapie popołudniowe losowania `Multi Multi` i `Kaskada`
- `draws-sync-eve` - `22:30` CET, łapie wszystkie gry wieczorne (Eurojackpot, Lotto, Lotto Plus, Mini Lotto, Ekstra Pensja, Ekstra Premia, Kaskada)
- `draws-sync-fast` - co `900s` (15 min), `trigger-sync` tylko dla `Keno` i `Szybkie 600`

Zmienne środowiskowe:

- `DRAW_SYNC_CRON_TZ`
- `DRAW_SYNC_NIGHTLY_HOUR`, `DRAW_SYNC_NIGHTLY_MINUTE`, `DRAW_SYNC_NIGHTLY_LOOKBACK`
- `DRAW_SYNC_DAY_HOUR`, `DRAW_SYNC_DAY_MINUTE`, `DRAW_SYNC_DAY_LOOKBACK`
- `DRAW_SYNC_EVE_HOUR`, `DRAW_SYNC_EVE_MINUTE`, `DRAW_SYNC_EVE_LOOKBACK`
- `DRAW_SYNC_FAST_INTERVAL`, `DRAW_SYNC_FAST_LOOKBACK`, `DRAW_SYNC_FAST_GAMES`
- `DRAW_SYNC_CRON_ONCE=true` wymusza pojedyncze uruchomienie workera do testów manualnych

Przykład manualnego testu jednorazowego przebiegu:

```bash
DRAW_SYNC_CRON_ONCE=true docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm draws-sync-nightly
```

Monitoring sync-jobów:

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml exec db \
  psql -U postgres -d postgres -c "
    select job_type, status, records_created, records_updated, records_skipped, created_at, finished_at
    from draw_sync_jobs
    order by created_at desc
    limit 20;
  "
```

Skrót lokalny:

```bash
./deploy/scripts/monitor-draw-sync.sh
```

## Profile opcjonalne

- `admin` - `studio`, `meta`, `analytics`
- `observability` - `analytics`

Przykład:

```bash
COMPOSE_PROFILES=admin docker compose --env-file .env up -d --build
```

## Struktura danych

- `volumes/postgres` - dane PostgreSQL
- `volumes/storage` - pliki storage
- `volumes/runtime` - tmp runtime i pliki migracyjne
- `volumes/runtime-config` - zaszyfrowany runtime config
- `volumes/backups` - backupy aplikacyjne i opsowe
- `volumes/logs` - logi pomocnicze skryptów/usług
- `volumes/snippets` - snippets Studio

## Skrypty

- `scripts/generate-secrets.sh` - generuje bezpieczne sekrety do `.env`
- `scripts/init-instance.sh` - przygotowuje katalogi i lokalną instancję
- `scripts/apply-migrations.sh` - aplikuje migracje SQL z repo do kontenera `db` (w tym moduł `draws`)
- `scripts/backup-instance.sh` - wykonuje ostrożny backup opsowy
- `scripts/restore-instance.sh` - wykonuje restore z archiwum backupu
- `scripts/smoke-test.sh` - uruchamia podstawowe testy dostępności stacka

## Uwaga o URL-ach lokalnych

Nie używaj `localhost` jako `VITE_SUPABASE_URL`, jeśli API ma wykonywać bootstrap/backup/migration wewnątrz Dockera. Domyślna konfiguracja używa `*.localhost`, które działa z przeglądarki i przez `extra_hosts` w kontenerze API.
