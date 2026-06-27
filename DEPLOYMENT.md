# DEPLOYMENT.md

## Cel dokumentu

Opisać sposób wdrożenia Predikty opartej o self-hosted AdminCore foundation.

## Aktualny stan dokumentu

Źródłem prawdy dla wdrożeń jest **jeden, repo-owned stack Docker Compose**: `deploy/compose.yaml`
wraz ze skryptami z `deploy/scripts/` i dokumentami operacyjnymi z `docs/ops/`. W tym jednym
Compose żyją zarówno usługi AdminCore (web, api, functions), jak i pełne self-hosted Supabase
(db, kong, auth, rest, realtime, storage, functions).

Stary model wdrożenia (osobne stacki `/docker/admincore-frontend` + `/docker/supabase`, build
do katalogu dist, `deploy.sh`) jest **deprecated** i opisany wyłącznie w sekcji
[Legacy (wygaszane)](#legacy-wygaszane) jako odniesienie dla bieżącej produkcji do czasu migracji.

## Środowisko produkcyjne

Projekt działa w trybie **fully self-hosted na VPS** z wykorzystaniem Docker Compose.
Nie ma zależności od Supabase Cloud, Netlify ani Vercel.

Środowiska:

- local (dev)
- production (VPS, Docker)

## Architektura (unified stack)

Cały stack jest definiowany w `deploy/compose.yaml`. Publicznie wystawiane są tylko frontend
(`admincore-web`) oraz gateway Supabase (`kong`); reszta usług działa na sieci `internal`.

```
Browser
  ├── admincore-web (nginx, static build, :8080)
  │     └── /api/* → admincore-api (Node.js, :8787)
  │                     ├── /api/bootstrap/*
  │                     ├── /api/backups/*
  │                     ├── /api/migrations/*
  │                     └── /api/draws/* (domain module)
  └── kong (Supabase gateway, :8000)
        ├── auth      (GoTrue)
        ├── rest      (PostgREST)
        ├── realtime
        ├── storage   (+ imgproxy)
        └── functions (Edge Functions, Deno)
                └── db (PostgreSQL, RLS aktywne wszędzie)

  [profil "admin"] studio, meta, analytics  — narzędzia operacyjne, domyślnie wyłączone
```

## Usługi w stacku

| Usługa                                     | Obraz / build                      | Rola                                                | Publiczny port       |
| ------------------------------------------ | ---------------------------------- | --------------------------------------------------- | -------------------- |
| `admincore-web`                            | `Dockerfile.web` (nginx)           | Frontend React/Vite + proxy `/api/*`                | `WEB_PORT` (8080)    |
| `admincore-api`                            | `Dockerfile.api` (Node)            | bootstrap, backup/restore, migracje, runtime config | wewn. (przez web)    |
| `functions`                                | `Dockerfile.functions` (Deno)      | Edge Functions                                      | wewn. (przez kong)   |
| `kong`                                     | `kong:3.9.x`                       | Gateway Supabase                                    | `KONG_PORT` (8000)   |
| `auth`                                     | `supabase/gotrue`                  | Auth (GoTrue)                                       | wewn.                |
| `rest`                                     | `postgrest`                        | REST API nad DB                                     | wewn.                |
| `realtime`                                 | `supabase/realtime`                | Realtime                                            | wewn.                |
| `storage` + `imgproxy`                     | `supabase/storage-api`, `imgproxy` | Storage + transformacje obrazów                     | wewn.                |
| `db`                                       | `supabase/postgres`                | PostgreSQL, źródło prawdy, RLS                      | wewn.                |
| `meta` _(profil admin)_                    | `supabase/postgres-meta`           | Backend dla Studio                                  | `META_PORT` (8081)   |
| `analytics` _(profil admin/observability)_ | `supabase/logflare`                | Logi/analityka                                      | wewn.                |
| `studio` _(profil admin)_                  | `supabase/studio`                  | Panel Supabase                                      | `STUDIO_PORT` (3000) |

Dane trzymane są w bind-mountach pod `DATA_ROOT` (domyślnie `deploy/volumes/`):
`postgres/`, `storage/`, `runtime/`, `runtime-config/` (zaszyfrowany bootstrap config), `backups/`,
`logs/`, `snippets/`.

## Deploy (unified)

Nowa instancja uruchamiana jest w całości z repo, z katalogu `deploy/`:

```bash
cd deploy
cp .env.example .env            # lub ./scripts/init-instance.sh (przygotowuje też katalogi danych)
./scripts/generate-secrets.sh   # wypełnia placeholdery __GENERATE_* realnymi sekretami
docker compose --env-file .env up -d --build
./scripts/apply-migrations.sh
./scripts/smoke-test.sh
```

> **Klucz Vault/pgsodium musi być trwały.** Obraz `db` trzyma klucz szyfrujący
> Vault w `/etc/postgresql-custom/pgsodium_root.key` — poza wolumenem danych.
> `generate-secrets.sh` tworzy go pod `${DATA_ROOT}/pgsodium/pgsodium_root.key`, a
> `compose.override.yaml` montuje go do kontenera. Bez tego KAŻDE odtworzenie
> kontenera `db` (`up --build`, zmiana obrazu) generuje nowy klucz i wszystkie
> sekrety Vault (klucze API providerów AI, SMTP, webhooki) stają się
> nieodszyfrowywalne — trzeba je wpisać ponownie. Nie usuwaj i nie nadpisuj tego pliku.

Domyślne URL-e lokalne:

- aplikacja: `http://admincore.localhost:8080`
- Supabase gateway: `http://supabase.localhost:8000`
- Studio (po włączeniu profilu `admin`): `http://127.0.0.1:3000`

Narzędzia operacyjne włącza się profilem:

```bash
COMPOSE_PROFILES=admin docker compose --env-file .env up -d --build
```

Aktualizacja istniejącej instancji: przebudowa i restart wybranych usług, np.
`docker compose --env-file .env up -d --build admincore-web admincore-api`, a następnie
`./scripts/apply-migrations.sh`, jeśli doszły nowe migracje.

### Moduł `draws` — migracje domenowe

Pełna implementacja modułu `domains/draws` obejmuje 15 migracji (podstawowa + seed + ewolucja):

| Plik                                                 | Zawartość                                                                                                                                                                                                                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20260624200000_domain_draws_schema.sql`             | 12 tabel rdzenia: `draw_games`, `draw_game_schedules`, `draw_results`, `draw_result_tiers`, `draw_stats_snapshots`, `generated_sets`, `user_draw_journal`, `user_draw_favorites`, `user_draw_transactions`, `draw_imports`, `draw_sync_jobs`, `draw_ai_explanations` |
| `20260625120000_seed_draws_data.sql`                 | Seed: 5 gier + 145 wyników + harmonogramy                                                                                                                                                                                                                            |
| `20260625121000_draws_statistics_computation.sql`    | `compute_draw_statistics()` i `compute_all_draw_statistics()`                                                                                                                                                                                                        |
| `20260626110000_cleanup_draws_test_games.sql`        | Cleanup testowych danych                                                                                                                                                                                                                                             |
| `20260626130000_draws_admin_permissions.sql`         | Permissiony admin: `draws.read/sync/import/manage/settings`                                                                                                                                                                                                          |
| `20260626140000_draw_ai_explanations_result_ref.sql` | FK `draw_result_id` w `draw_ai_explanations`                                                                                                                                                                                                                         |
| `20260626200000_draws_openapi_phase1_core.sql`       | Rozszerzenie do 10 gier, nowe tabele OpenAPI metadata, harmonogramy interwałowe                                                                                                                                                                                      |
| `20260626213000_draws_schedule_repairs.sql`          | Naprawa harmonogramów dla gier szybkich                                                                                                                                                                                                                              |
| `20260626220000_draws_schedule_constraints.sql`      | Constrainty spójności harmonogramów                                                                                                                                                                                                                                  |
| `20260626223000_draws_schedule_index_repair.sql`     | Indeks unikalny harmonogramów                                                                                                                                                                                                                                        |
| `20260627010000_draws_wallet_support.sql`            | Portfel: `journal_entry_id` nullable, kategorie transakcji                                                                                                                                                                                                           |
| `20260627100000_draws_catalog_and_locations.sql`     | Katalog zdrapek/gierek/losów i lokalizacje                                                                                                                                                                                                                           |
| `20260627110000_draws_subscriptions.sql`             | Subskrypcje użytkownika na gry                                                                                                                                                                                                                                       |
| `20260627120000_multi_multi_minmax.sql`              | `main_numbers_count_min` dla Multi Multi                                                                                                                                                                                                                             |

Migracje aplikuje się automatycznie przez `apply-migrations.sh` — są sortowane po dacie i wykonywane w kolejności.

## Publiczne wystawienie za reverse proxy (single-domain)

`admincore-web` (nginx) potrafi obsłużyć **jedną domenę** dla całej aplikacji: serwuje SPA,
proxuje `/api/*` do `admincore-api`, a ścieżki Supabase
(`/auth`, `/rest`, `/realtime`, `/storage`, `/functions`, `/graphql`) do `kong`. Dzięki temu
przeglądarka rozmawia z jednym originem — bez CORS i bez osobnej domeny dla Supabase. Routing
jest zdefiniowany w `deploy/nginx/default.conf` (websocket upgrade dla realtime,
`client_max_body_size 50m` dla storage).

Kroki (przykład dla `https://admincore.example`):

1. **`deploy/.env`** — ustaw publiczną domenę (to samo dla aplikacji i Supabase):
   ```
   APP_BASE_URL=https://admincore.example
   VITE_SUPABASE_URL=https://admincore.example
   ADDITIONAL_REDIRECT_URLS=https://admincore.example,https://admincore.example/dashboard
   ```
2. **Przebuduj front i zrekreuj usługi auth/storage/functions** (czytają nową domenę z env):
   ```bash
   docker compose --env-file .env up -d --build
   ```
   `VITE_SUPABASE_URL` jest wstrzykiwany do buildu — zmiana domeny wymaga przebudowy `admincore-web`.
3. **Podłącz `admincore-web` do sieci reverse proxy** przez `deploy/compose.override.yaml`
   (wzorzec w `deploy/compose.override.example.yaml`), aby proxy widział kontener po aliasie.
   Override jest ładowany automatycznie przy `docker compose` uruchamianym z katalogu `deploy/`.
4. **W reverse proxy** (np. Nginx Proxy Manager / npmplus / Traefik) skonfiguruj host:
   - cel: `http://admincore-web:80` (po wspólnej sieci docker),
   - **Websockets: ON** (realtime),
   - TLS (Let's Encrypt), wymuszenie HTTPS, HTTP/2,
   - `client_max_body_size 50m;` (upload do storage).

W tym modelu **nie** publikuj portów `admincore-web`/`kong` na hosta — ruch wchodzi wyłącznie
przez reverse proxy. Tryb z bezpośrednim bindowaniem portów pozostaje w
`compose.override.example.yaml` jako wariant alternatywny (np. dev/LAN).

## Zmienne środowiskowe

Źródłem prawdy dla wszystkich zmiennych instancji jest **`deploy/.env`** (szablony:
`deploy/.env.example` i `deploy/.env.template`). Plik `.env` nie jest commitowany.

### Build (frontend)

Zmienne `VITE_*` trafiają do obrazu `admincore-web` jako build args (Compose podstawia je z `.env`):

```
VITE_SUPABASE_URL=https://<supabase-domena>     # musi być osiągalny z przeglądarki
VITE_SUPABASE_PUBLISHABLE_KEY=<anon-public-key>
VITE_SUPABASE_PROJECT_ID=<project-ref>
```

### Runtime (admincore-api)

Ustawiane przez Compose w usłudze `admincore-api`:

```
API_PORT=8787
BOOTSTRAP_CONFIG_ENCRYPTION_KEY=<min. 32 znaki>   # AES dla runtime config
BOOTSTRAP_CONFIG_PATH=/app/runtime-config/bootstrap-config.enc.json
BACKUP_PG_DSN=postgresql://postgres:<POSTGRES_PASSWORD_URI>@db:5432/postgres?sslmode=require
POSTGRES_PASSWORD_URI=<url-encoded-POSTGRES_PASSWORD>
BOOTSTRAP_SETUP_TOKEN=<losowy-token-pierwszego-setupu>
BOOTSTRAP_ALLOW_LOCAL_SUPABASE_URLS=false
BACKUP_ENCRYPTION_KEY=<min. 32 znaki>              # AES dla archiwów backupu w spoczynku
```

Uwaga: gdy haslo zawiera znaki specjalne (`/`, `+`, `=`), do DSN uzywaj
`POSTGRES_PASSWORD_URI` (url-encoded), bo surowe haslo moze uszkodzic URI.

Lokalny dev z `npm run dev` używa hostowego procesu Node, nie kontenera `admincore-api`.
Jeśli chcesz wykonywać backup/restore z hosta, wystaw lokalnego Postgresa na `127.0.0.1:15433`
i ustaw w głównym `.env`:

```
BACKUP_PG_DSN=postgresql://postgres:<POSTGRES_PASSWORD_URI>@127.0.0.1:15433/postgres
```

Klucze Supabase (`ANON_KEY`, `SERVICE_ROLE_KEY`, `JWT_SECRET`, `POSTGRES_PASSWORD` itd.) są
konsumowane przez usługi `kong`, `auth`, `rest`, `storage`, `functions`, `studio` i również
pochodzą z `deploy/.env`. `admincore-api` łączy się z Supabase przez runtime bootstrap config
(zaszyfrowany plik), nie przez zmienne build-time.

## Kolejność pierwszego wdrożenia

### 1. Przygotowanie i sekrety

- `cp .env.example .env` (lub `./scripts/init-instance.sh`),
- uzupełnić hosty/URL-e (`APP_BASE_URL`, `VITE_SUPABASE_URL`, `ADDITIONAL_REDIRECT_URLS`),
- `./scripts/generate-secrets.sh` — wygenerowanie JWT_SECRET, ANON_KEY, SERVICE_ROLE_KEY,
  POSTGRES_PASSWORD, POSTGRES_PASSWORD_URI, BOOTSTRAP_CONFIG_ENCRYPTION_KEY, BACKUP_ENCRYPTION_KEY,
  certu SSL Postgresa i pozostałych sekretów.

### 2. Start stacka

- `docker compose --env-file .env up -d --build`,
- poczekać aż `db`, `kong`, `auth`, `storage` zgłoszą `healthy`.

### 3. Migracje i seedy

- `./scripts/apply-migrations.sh` — wszystkie migracje z `supabase/migrations/`,
- zweryfikować seed data (permissions, webhook_events, email_templates, system_modules,
  branding defaults).

### 4. Bootstrap administratora

- otworzyć setup wizard (`/setup`) lub ręcznie wywołać `POST /api/bootstrap/initialize`
  z trybem `seed_default` i podać dane pierwszego super_admina.

### 5. Weryfikacja połączeń

- `./scripts/smoke-test.sh`,
- frontend łączy się z Supabase (anon key),
- `/api/bootstrap/status` zwraca `ready`,
- Edge Functions dostępne przez `kong`.

### 6. Smoke tests po wdrożeniu

- login, register, onboarding, admin access,
- users CRUD, role update, maintenance mode,
- webhook test dispatch, SMTP test connection.

---

## Konfiguracja Google OAuth (self-hosted)

### Wymagania wstępne

Google OAuth wymaga rejestracji aplikacji w Google Cloud Console i skonfigurowania
zmiennych środowiskowych usługi `auth` (GoTrue). Sekrety OAuth **NIE są przechowywane w bazie danych**
— trafiają wyłącznie do env kontenera `auth` przez `deploy/.env`.

### Zmienne środowiskowe GoTrue

Ustaw w `deploy/.env` (Compose przekazuje je do usługi `auth`):

```
GOTRUE_EXTERNAL_GOOGLE_ENABLED=true
GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=<twoje-client-id>.apps.googleusercontent.com
GOTRUE_EXTERNAL_GOOGLE_SECRET=<twój-client-secret>
APP_BASE_URL=https://<twoja-domena>             # → GOTRUE_SITE_URL
ADDITIONAL_REDIRECT_URLS=https://<twoja-domena>/dashboard   # → GOTRUE_URI_ALLOW_LIST
```

### Callback URL do rejestracji w Google Cloud Console

```
https://<VITE_SUPABASE_URL>/auth/v1/callback
```

Wartość dostępna w **Panelu Admina → Ustawienia → Autoryzacja** przy dostawcy Google (przycisk kopiowania).

### Procedura konfiguracji krok po kroku

1. Utwórz projekt w [Google Cloud Console](https://console.cloud.google.com/).
2. Włącz **Google Identity** (dawniej Google+ API).
3. W sekcji "Credentials" utwórz **OAuth 2.0 Client ID** (typ: _Web application_).
4. W polu "Authorized redirect URIs" dodaj: `https://<VITE_SUPABASE_URL>/auth/v1/callback`
5. Skopiuj **Client ID** i **Client Secret**.
6. Ustaw zmienne GoTrue w `deploy/.env` (patrz wyżej) i zrestartuj usługę `auth`:
   ```bash
   docker compose --env-file deploy/.env -f deploy/compose.yaml restart auth
   ```
7. W **Panelu Admina → Ustawienia → Autoryzacja** włącz dostawcę _google_ przełącznikiem.
8. Na stronie logowania pojawi się przycisk „Zaloguj przez Google" — przetestuj flow.

### Troubleshooting

| Problem                              | Przyczyna                                     | Rozwiązanie                                                           |
| ------------------------------------ | --------------------------------------------- | --------------------------------------------------------------------- |
| Przycisk Google nie pojawia się      | Dostawca wyłączony w panelu lub brak migracji | Sprawdź toggle w Autoryzacja; zastosuj migrację `20260519120000_*`    |
| `redirect_uri_mismatch`              | Callback URL w Google Console nie pasuje      | URI musi być dokładnie `https://<VITE_SUPABASE_URL>/auth/v1/callback` |
| Komunikat błędu na stronie logowania | GoTrue zwrócił błąd OAuth (np. anulowanie)    | Widoczny jako toast — szczegóły w parametrze `?error=` URL            |
| Profil nie tworzony po OAuth         | Brak triggera `on_auth_user_created`          | Sprawdź migrację `20260402114733_*` (trigger `handle_new_user`)       |

## Konfiguracja Google Tag Manager

AdminCore ładuje Google Analytics przez kontener Google Tag Manager. Nie ustawiaj
osobnego `gtag.js` w `index.html`; tag GA4, reguły i dodatkowe zdarzenia skonfiguruj
w Google Tag Managerze.

1. Zastosuj migracje bazy danych.
2. W Google Tag Manager utwórz kontener typu **Web** i skopiuj identyfikator `GTM-...`.
3. W **Panelu Admina → Ustawienia → Analityka** wpisz `Container ID` i włącz kontener.
4. Zapisz ustawienia. Kontener będzie ładowany publicznie po starcie aplikacji.

Konfiguracja jest przechowywana w `app_settings`, a publiczny frontend odczytuje tylko
bezpieczne pola przez RPC `get_public_analytics_config()`. Zmiana ID nie wymaga przebudowy
obrazu `admincore-web`.

## Konfiguracja płatności

Moduł płatności działa przez backend `admincore-api`; sekrety providerów nie trafiają
do frontendu ani do `app_settings`.

Ustaw w `deploy/.env`:

```
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
BUYMEACOFFEE_WEBHOOK_SECRET=<opcjonalny-sekret-hmac>
# Tylko dev: BUYMEACOFFEE_ALLOW_UNSIGNED_WEBHOOKS=true
```

Endpointy webhooków:

```
https://<APP_BASE_URL>/api/payments/webhooks/stripe
https://<APP_BASE_URL>/api/payments/webhooks/buymeacoffee
```

W **Panelu Admina → Ustawienia → Płatności** włącz providerów, utwórz plany i
mapowania. Stripe wymaga `Price ID` z dashboardu Stripe. Buy Me a Coffee może
mapować wsparcie po `level ID` albo minimalnej kwocie; jeśli webhook nie zawiera
`user_id`, transakcja zostanie zapisana jako nierozpoznana do ręcznego rozliczenia.

## Wymagania infrastrukturalne

### Runtime Control Plane

- serwerowy runtime config (`BOOTSTRAP_CONFIG_ENCRYPTION_KEY`),
- persistent volume na backupy (`DATA_ROOT/backups`),
- endpointy operacyjne `/api/bootstrap/*`, `/api/backups/*`, `/api/migrations/*`.

### Persistent storage

- katalog na backupy (`DATA_ROOT/backups`),
- katalog tymczasowy na restore/migration jobs (`DATA_ROOT/runtime`),
- rotacja i monitoring miejsca.

### Operacyjny rollout backup/restore

Przed włączeniem funkcji backup/restore:

- przetestować create backup,
- przetestować restore do testowej bazy,
- przetestować listę backupów w setup wizard,
- przetestować zgodność app_version i db_schema_version.
- używać wyłącznie backupów z profilem live restore `runtime_live_v1`.
- wykonać checklistę z [docs/ops/ADMINCORE_BACKUP_RESTORE_RUNBOOK.md](docs/ops/ADMINCORE_BACKUP_RESTORE_RUNBOOK.md).
- przy incydencie lub cyklicznie wykonać rotację wg [docs/ops/ADMINCORE_SECRET_ROTATION_RUNBOOK.md](docs/ops/ADMINCORE_SECRET_ROTATION_RUNBOOK.md).
- po zmianach security/audytu wykonać smoke wg [docs/ops/ADMINCORE_AUDIT_HARDENING_STAGING_SMOKE.md](docs/ops/ADMINCORE_AUDIT_HARDENING_STAGING_SMOKE.md).

---

## Legacy (wygaszane)

> **Deprecated.** Poniższy model dotyczy wyłącznie bieżącej produkcji na obecnym VPS do czasu
> migracji na unified stack. Nowych instancji **nie** stawiaj w ten sposób — używaj
> `deploy/compose.yaml`. Artefakty legacy w korzeniu repo (`deploy.sh`, `frontend/`, `runtime/`,
> `scripts/`) zostały **wycofane i zarchiwizowane** do
> `/opt/admincore/_legacy_retired_2026-05-30.tar.gz` (poza repo). Poniższy opis ma charakter
> wyłącznie historyczny.

W modelu legacy Supabase i frontend były osobnymi stackami:

```
Browser
  └── nginx (Docker, /docker/admincore-frontend)
        ├── /     → frontend static dist (/opt/admincore/frontend/dist)
        └── /api/* → admincore-api (Node.js, Docker)
              └── Supabase self-hosted (/docker/supabase, osobny Compose)
```

Wdrożenie legacy uruchamiał skrypt `/opt/admincore/deploy.sh`, który: robił `git pull`,
warunkowo `npm ci`, `npm run build` ze zmiennymi z `/opt/admincore/.env.build`, podmieniał
`/opt/admincore/frontend/dist`, syncował Edge Functions do `/docker/supabase/volumes/functions/`,
aplikował migracje przez `scripts/apply-migrations.py`, warunkowo rebuildował `admincore-api`
i przeładowywał nginx.
