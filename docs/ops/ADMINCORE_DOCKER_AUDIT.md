<!-- Ten dokument opisuje AdminCore foundation używany przez Prediktę. Ścieżki i nazwy techniczne zachowują historyczną zgodność. -->

# ADMINCORE_DOCKER_AUDIT.md

## Cel audytu

Ustalić, jakie elementy są dziś wymagane do działania AdminCore oraz co blokuje uruchamianie nowych instancji jako jednego, wersjonowanego stacka Docker Compose.

## Stan wyjściowy

Aktualny runtime produkcyjny działa na VPS, ale jest rozproszony poza repo `app/`.

### Wykryte lokalizacje operacyjne poza repo

- `/opt/admincore/deploy.sh` - aktualny deploy na VPS
- `/opt/admincore/scripts/apply-migrations.py` - aktualny runner migracji SQL
- `/docker/admincore-frontend/compose.yaml` - osobny compose dla `nginx + admincore-api`
- `/docker/supabase-admincore/compose.yaml` - osobny compose dla self-hosted Supabase

## Wykryte komponenty

### Frontend

- React + Vite + TypeScript
- statyczny build przez `npm run build`
- nginx jako runtime produkcyjny

Źródła:
- `package.json`
- `vite.config.ts`
- `frontend/nginx/default.conf`

### Backend API

- Node.js HTTP server z `server/api-server.ts`
- endpointy operacyjne:
  - `/api/bootstrap/*`
  - `/api/backups/*`
  - `/api/migrations/*`

### Supabase self-hosted

W aktualnym stacku VPS występują:

- `kong`
- `auth` / GoTrue
- `rest` / PostgREST
- `realtime`
- `storage`
- `imgproxy`
- `functions` / edge-runtime
- `db` / postgres
- opcjonalnie operacyjnie także `studio`, `meta`, `analytics`, `supavisor`, `vector`

### Edge Functions

W repo istnieją funkcje:

- `admin-users`
- `dispatch-webhook`
- `test-smtp`
- `db-management`
- `ai-providers`

Źródło: `supabase/functions/**`

### Migracje Supabase

- wszystkie migracje SQL są w `supabase/migrations/**`

### Runtime bootstrap

- aktywna konfiguracja połączenia nie jest trzymana wyłącznie w DB
- zaszyfrowany plik runtime config:
  - domyślnie `.runtime/bootstrap-config.enc.json`
- szyfrowanie przez `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`

### Backup / restore / migration engine

- backup manager i migration manager są zaimplementowane po stronie `server/`
- backup logicznie tworzy:
  - `roles.sql`
  - `schema.sql`
  - `data.sql`
  - manifest
  - storage archive
- snapshot historii migracji
- live restore akceptuje tylko backupi z profilem `runtime_live_v1`
- live restore nie przywraca ról PostgreSQL i wyklucza tabele sterujące backup/migration/audit
- restore używa `psql` dla `schema.sql` i `data.sql` oraz przywraca storage
- backup/restore są dostępne wyłącznie dla `super_admin`

## Wymagane porty

### Publiczne

- `80` - nginx `admincore-web` w kontenerze
- `8000` - Supabase gateway / Kong
- `3000` - Studio, tylko jeśli włączone
- `8081` - Postgres Meta, tylko jeśli włączone

### Wewnętrzne

- `8787` - `admincore-api`
- `5432` - postgres
- `9999` - GoTrue
- `3000` - PostgREST
- `4000` - realtime
- `5000` - storage
- `5001` - imgproxy
- `9000` - edge-runtime behind Kong

## Wymagane wolumeny / katalogi danych

- postgres data
- storage data
- runtime temp data
- runtime config data
- backups
- logs
- snippets dla Studio

## Wymagane ENV

### Frontend

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_SUPABASE_PROJECT_ID`
- opcjonalnie `VITE_APP_VERSION`

### API / backend

- `API_PORT`
- `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`
- `BOOTSTRAP_CONFIG_PATH`
- `BOOTSTRAP_MIN_SCHEMA_VERSION`
- `BACKUP_STORAGE_ROOT`
- `BACKUP_PG_DSN`

### Supabase core

- `POSTGRES_PASSWORD`
- `POSTGRES_DB`
- `POSTGRES_PORT`
- `JWT_SECRET`
- `ANON_KEY`
- `SERVICE_ROLE_KEY`
- `SUPABASE_PUBLISHABLE_KEY`
- `DASHBOARD_USERNAME`
- `DASHBOARD_PASSWORD`

### Dodatkowe operacyjne

- `PG_META_CRYPTO_KEY`
- `SECRET_KEY_BASE`
- `LOGFLARE_PUBLIC_ACCESS_TOKEN`
- `LOGFLARE_PRIVATE_ACCESS_TOKEN`
- `SMTP_*`
- `GOTRUE_EXTERNAL_GOOGLE_*`

## Zależności między usługami

- `admincore-web` zależy od `admincore-api`
- `admincore-api` zależy od `db` i `kong`
- `auth`, `rest`, `realtime`, `storage`, `meta`, `analytics` zależą od `db`
- `storage` zależy dodatkowo od `rest` i `imgproxy`
- `kong` routuje do `auth`, `rest`, `realtime`, `storage`, `functions`
- `studio` zależy od `analytics` i `meta`

## Twarde ścieżki i zależności od aktualnego VPS

- `/opt/admincore/frontend/dist`
- `/opt/admincore/runtime`
- `/docker/admincore-frontend`
- `/docker/supabase-admincore`
- `/opt/admincore/deploy.sh`
- `/opt/admincore/scripts/apply-migrations.py`

## Problemy blokujące replikację

### 1. Brak repo-owned Dockerfiles i Compose

Repo wcześniej opisywało architekturę, ale nie dostarczało własnych artefaktów uruchomieniowych.

### 2. Niespójny kontrakt portów API

- kod i nginx używają `8787`
- stare docs i stare `.env.example` używają `3001`

### 3. Backup/restore zależny od binarek systemowych

`pg_dumpall`, `pg_dump`, `psql`, `tar` muszą być obecne w obrazie API lub runnerze opsowym.

### 4. Runtime produkcyjny był rozbity na dwa compose i zewnętrzne skrypty

To utrudnia tworzenie nowych instancji z jednego źródła prawdy.

### 5. `localhost` nie nadaje się jako wspólny URL Supabase dla browser + API w Dockerze

Przeglądarka i API w kontenerze muszą widzieć ten sam URL. Dla lokalnych instancji rekomendowany jest wzorzec `*.localhost`.

### 6. `.env` jest śledzony przez git

To ryzyko bezpieczeństwa i reprodukcji. Sama zmiana `.gitignore` nie odśledzi istniejącego pliku.

## Rekomendowany docelowy układ stacka

### Baseline

- `admincore-web`
- `admincore-api`
- `db`
- `kong`
- `auth`
- `rest`
- `realtime`
- `storage`
- `imgproxy`
- `functions`

### Profile opcjonalne

- `studio`
- `meta`
- `analytics`

## Ryzyka

### Ryzyka techniczne

- restore jest operacją destrukcyjną i wymaga jawnej zgody operatora
- nie wszystkie stare przepływy VPS można 1:1 utrzymać bez zachowania kompatybilności dokumentacyjnej
- lokalny bootstrap wymaga poprawnie osiągalnych URL-i publicznych

### Ryzyka bezpieczeństwa

- tracked `.env`
- możliwość przypadkowego publikowania sekretów w compose override lub lokalnych backupach
- zbyt szerokie wystawienie portów Supabase przy złym `.env`

## Wniosek

AdminCore ma już komplet logiki aplikacyjnej i operacyjnej potrzebnej do bycia corem SaaS, ale wcześniej brakowało repo-owned warstwy Docker/ops. Docelowy stack powinien być utrzymywany w repo jako wersjonowany template, z kontrolowanym generowaniem sekretów, własnym Compose oraz dokumentacją release i tworzenia nowych instancji.
