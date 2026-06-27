<!-- Ten dokument opisuje AdminCore foundation używany przez Prediktę. Ścieżki i nazwy techniczne zachowują historyczną zgodność. -->

# ADMINCORE_STACK_DESIGN.md

## Cel

Zaprojektować jeden spójny stack Docker Compose dla AdminCore jako wersjonowanego core nowych aplikacji SaaS.

## Założenia

- brak zmian UI, routingu i design systemu
- jeden repo-owned punkt wejścia: `deploy/compose.yaml`
- brak realnych sekretów w repo
- nowa instancja powinna dać się uruchomić z `deploy/.env`
- publicznie wystawiamy tylko frontend i gateway Supabase

## Architektura docelowa

```text
Browser
  -> admincore-web (nginx + static build)
      -> /api/* -> admincore-api
  -> kong (Supabase gateway)
      -> auth
      -> rest
      -> realtime
      -> storage
      -> functions
          -> db
```

## Serwisy baseline

### admincore-web

- obraz: `admincore-web`
- build z `Dockerfile.web`
- runtime: nginx
- odpowiedzialność: frontend React/Vite i proxy do `/api/*`

### admincore-api

- obraz: `admincore-api`
- build z `Dockerfile.api`
- odpowiedzialność:
  - bootstrap
  - backup/restore manager
  - migration manager
  - payment checkout/webhook API
  - API keys CRUD i verification API
  - runtime config

### db

- postgres Supabase image
- źródło prawdy dla danych i RLS

### kong

- jeden publiczny gateway do Supabase
- auth / rest / realtime / storage / functions

### auth

- GoTrue

### rest

- PostgREST

### realtime

- Supabase Realtime

### storage

- Storage API
- domyślnie backend plikowy dla template’u core

### imgproxy

- transformacje obrazów storage

### functions

- edge-runtime
- funkcje budowane z wersjonowanego repo

## Serwisy opcjonalne

### studio

- profil `admin`
- nie jest wymagany do działania aplikacji końcowej

### meta

- profil `admin`

### analytics

- profil `admin` lub `observability`

### draws-sync-cron

- worker działający w tle w compose
- uruchamia dzienny sync aktualnych wyników dla aktywnych gier
- wymaga skonfigurowanego `LOTTO_API_KEY`
- nie wystawia żadnych portów publicznych

## Sieci

### internal

- komunikacja między usługami stacka

### public

- mapowanie portów hosta dla `admincore-web`, `kong`, opcjonalnie `studio`

## Wolumeny i bind mounts

### Obowiązkowe

- `volumes/postgres`
- `volumes/storage`
- `volumes/runtime`
- `volumes/runtime-config`
- `volumes/backups`
- `volumes/logs`

### Opcjonalne

- `volumes/snippets`

## Healthchecki

- `admincore-web` -> `GET /`
- `admincore-api` -> `GET /api/bootstrap/status`
- `kong` -> `kong health`
- `auth` -> `GET /health`
- `db` -> `pg_isready`
- `storage` -> `GET /status`
- `realtime` -> health endpoint
- `studio` / `analytics` tylko gdy profile są aktywne

## Zasady publicznej ekspozycji

- publicznie: `admincore-web`, `kong`
- lokalnie lub za reverse proxy: `studio`, `meta`
- nigdy publicznie: `db`, `rest`, `auth`, `storage`, `realtime`, `functions`

## Zasady wersjonowania obrazów

- `admincore-web:<semver>`
- `admincore-api:<semver>`
- `admincore-functions:<semver>`
- dodatkowo tagi `<semver>-<gitsha>`
- `latest` wyłącznie pomocniczo

## Zasady środowiskowe

- `VITE_SUPABASE_URL` musi być osiągalny z przeglądarki
- `SUPABASE_INTERNAL_URL` wskazuje wewnętrzny gateway Supabase dla `admincore-api` (`http://kong:8000` w compose)
- lokalnie rekomendowane są hosty `*.localhost`
- `BOOTSTRAP_CONFIG_ENCRYPTION_KEY` zawsze poza repo
- `BACKUP_PG_DSN` budowany z env compose i sieci `internal`
- sekrety płatności (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `BUYMEACOFFEE_WEBHOOK_SECRET`) są wyłącznie w runtime env

## Proces uruchomienia nowej instancji

```bash
cd deploy
cp .env.example .env
./scripts/generate-secrets.sh
docker compose --env-file .env up -d --build
./scripts/apply-migrations.sh
./scripts/smoke-test.sh
```

## Otwarte ryzyka

- tracked `.env` wymaga osobnej decyzji repozytoryjnej
- legacy produkcja nadal korzysta z zewnętrznych ścieżek VPS
- przy lokalnych URL-ach innych niż `*.localhost` operator musi zapewnić, że browser i API widzą ten sam adres Supabase
