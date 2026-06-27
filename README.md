# Predikta

## Predikta

Predikta to polskojęzyczna platforma analityczno-statystyczna rozwijana na własnym, self-hosted fundamencie administracyjnym.

Repo łączy dwie warstwy:

- rdzeń operacyjny i administracyjny oparty o istniejący foundation stack,
- moduły domenowe rozwijane pod `domains/<domain-key>`.

Pierwszym planowanym modułem domenowym jest `domains/draws`, czyli neutralny moduł analizy historycznych losowań, statystyk, generatorów zestawów i prywatnego dziennika użytkownika.

## Granice produktu

- Predikta nie jest operatorem hazardu.
- Predikta nie sprzedaje kuponów, nie przyjmuje stawek i nie gwarantuje wygranych.
- Moduły domenowe używają neutralnych kluczy technicznych; nazwy własne gier (Lotto, Eurojackpot itp.) są używane w UI wyłącznie informacyjnie na podstawie art. 156 p.w.p.

## Po co ten projekt istnieje

Projekt rozwija Prediktę w dwóch warstwach: stabilnym foundation operacyjnym i modułach domenowych budowanych na wspólnej bazie. Obecny rdzeń zapewnia między innymi:

- auth,
- onboarding,
- profile,
- role i permissions,
- settings,
- branding,
- audit log,
- users management,
- webhooki,
- konfiguracja providerów AI,
- analityka GTM,
- klucze API dla integracji.

Foundation zawiera też techniczne moduły opcjonalne poza obecnym MVP produktu, w tym płatności, backup / restore i migracje.

## Co zawiera MVP

### Platform Core

- login / register / forgot / reset
- Google OAuth
- MFA/TOTP
- profile
- user area
- admin area
- users
- groups
- roles i permissions
- audit log
- branding i themes
- SMTP
- email templates
- auth providers
- registration settings
- maintenance mode
- webhooks
- AI Providers (konfiguracja providerów modeli AI)
- API keys (klucze użytkowników i panel admina)

### Pierwszy moduł domenowy (`domains/draws`)

- analiza losowań
- historia wyników
- statystyki i snapshoty
- generator zestawów z disclaimerem
- prywatny dziennik użytkownika
- import i synchronizacja danych
- AI explanations w modelu edukacyjnym

Płatności pozostają modułem technicznym foundation i nie są częścią obecnego MVP produktu Predikta.

## Czego nie zawiera teraz

- multi-tenant
- feature flags
- impersonation
- enterprise SSO

## Stack

- React
- Vite
- TypeScript
- Tailwind CSS
- shadcn/ui
- React Router
- TanStack Query
- react-hook-form
- zod
- Supabase self-hosted (Docker)
- nginx (reverse proxy, Docker)
- Node.js API server (Docker)

## Zmienne środowiskowe

### Frontend (publiczne — trafiają do buildu)

| Zmienna                         | Opis                                                          |
| ------------------------------- | ------------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | URL self-hosted Supabase (np. `https://supabase.example.com`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Anon/publishable key projektu                                 |
| `VITE_SUPABASE_PROJECT_ID`      | ID projektu Supabase                                          |

### Backend/API (serwerowe — nigdy do frontendu)

| Zmienna                           | Opis                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------ |
| `SUPABASE_SERVICE_ROLE_KEY`       | Service role key — wyłącznie dla admincore-api (Docker env)                          |
| `SUPABASE_INTERNAL_URL`           | Wewnętrzny URL Supabase dla kontenera `admincore-api` (domyślnie `http://kong:8000`) |
| `BOOTSTRAP_CONFIG_ENCRYPTION_KEY` | Klucz szyfrowania runtime config (min. 32 znaki)                                     |
| `STRIPE_SECRET_KEY`               | Sekretny klucz Stripe do tworzenia checkout sessions                                 |
| `STRIPE_WEBHOOK_SECRET`           | Sekret podpisu webhooków Stripe                                                      |
| `BUYMEACOFFEE_WEBHOOK_SECRET`     | Opcjonalny sekret HMAC webhooków Buy Me a Coffee                                     |
| `LOTTO_API_BASE_URL`              | Base URL LOTTO OpenAPI (domyślnie `https://developers.lotto.pl`)                     |
| `LOTTO_API_KEY`                   | Sekret API lotto.pl do synchronizacji wyników (backend-only)                         |

> **Ważne:** `SUPABASE_SERVICE_ROLE_KEY` nigdy nie trafia do frontendu ani do buildu Vite.
> Operacje wymagające service role key są realizowane wyłącznie przez admincore-api po stronie serwera.

## Źródła prawdy

- AGENTS.md
- PRD.md
- UX_UI_GUIDELINES.md
- DB_SCHEMA.md
- API.md
- SECURITY.md
- LEGAL_COMPLIANCE.md

## Docelowa struktura projektu

- `domains/<domain-key>`
- `domains/draws`
- src/app
- src/features/auth
- src/features/profile
- src/features/notifications
- src/features/admin-users
- src/features/admin-groups
- src/features/admin-roles
- src/features/admin-settings
- src/features/branding
- src/features/audit
- src/components/shared
- src/lib
- src/hooks
- supabase/functions
- supabase/migrations

## Quick start

### Docker Compose core

Repo zawiera teraz wersjonowany template stacka w `deploy/`.

```bash
cd deploy
cp .env.example .env
./scripts/generate-secrets.sh
docker compose --env-file .env up -d --build
./scripts/apply-migrations.sh
./scripts/smoke-test.sh
```

Szczegóły:

- `deploy/README.md`
- `docs/ops/ADMINCORE_DOCKER_AUDIT.md`
- `docs/ops/ADMINCORE_STACK_DESIGN.md`
- `docs/ops/ADMINCORE_SECRET_ROTATION_RUNBOOK.md`
- `docs/ops/ADMINCORE_AUDIT_HARDENING_STAGING_SMOKE.md`

### 1. Zmienne środowiskowe

Skopiuj `.env.example` do `.env` i uzupełnij wartości:

```bash
cp .env.example .env
```

| Zmienna                           | Opis                                                                                               |
| --------------------------------- | -------------------------------------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`               | URL self-hosted Supabase osiągalny z przeglądarki i runtime (np. `http://supabase.localhost:8000`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY`   | Anon/public key projektu                                                                           |
| `VITE_SUPABASE_PROJECT_ID`        | ID projektu                                                                                        |
| `BOOTSTRAP_CONFIG_ENCRYPTION_KEY` | Klucz szyfrowania runtime config (min. 32 znaki)                                                   |
| `BOOTSTRAP_SETUP_TOKEN`           | Opcjonalny token wymagany przez pre-setup endpointy bootstrap                                      |
| `POSTGRES_PASSWORD_URI`           | URL-encoded haslo Postgresa wykorzystywane w DSN usług Compose                                     |
| `BACKUP_PG_DSN`                   | Wymagane dla `npm run dev`, bo backup/restore działa wtedy z hostowego procesu Node                |

### 2. Migracje Supabase

```bash
cd deploy && ./scripts/apply-migrations.sh
```

### 3. Uruchomienie lokalne

```bash
npm install
npm run dev
```

Aplikacja dostępna na `http://localhost:8080`.

### 3a. Backup/restore w lokalnym stacku

Przy `npm run dev` endpointy `/api/backups/*` obsługuje hostowy proces Node wpięty do Vite.
Żeby backup/restore działał lokalnie, ten proces musi mieć bezpośredni dostęp do Postgresa.
Repo jest teraz skonfigurowane pod domyślny lokalny tor:

- `deploy/compose.yaml` publikuje Postgresa na `127.0.0.1:15433`
- `.env` ustawia `BACKUP_PG_DSN=postgresql://postgres:${POSTGRES_PASSWORD_URI}@127.0.0.1:15433/postgres`

Jeśli zmienisz hasło albo port w `deploy/.env`, zaktualizuj też `BACKUP_PG_DSN` w głównym `.env`.

```bash
npm run dev:stack
npm run dev
```

Szybka weryfikacja po stronie hosta:

```bash
pg_isready -h 127.0.0.1 -p 15433
```

### 4. Pierwszy start

Po pierwszym uruchomieniu bez skonfigurowanej bazy danych aplikacja uruchomi **Setup Wizard** (`/setup`).
Przejdź przez wizard, by połączyć się z Supabase i zainicjalizować schemat.

### 5. Pierwszy super_admin

Zarejestruj się przez UI — pierwszy zarejestrowany użytkownik automatycznie otrzymuje rolę `super_admin` (seed data).

### 6. Weryfikacja

- `npm run typecheck` — sprawdzenie TypeScript
- `npm run lint` — sprawdzenie ESLint
- `npm run test` — testy
- `npm run build` — build produkcyjny

### 7. Factory nowej instancji

Jeśli chcesz uruchomić nową aplikację na osobnym VPS, użyj manifestu instancji i factory:

```bash
npm run instance:provision -- --manifest instances/example.instance.yaml
```

Założenie v1: jeden checkout repo tworzy jedną odseparowaną instancję aplikacji z pełnym adminem i pustym public/business.

Pełny runbook: `docs/ops/ADMINCORE_INSTANCE_VPS_RUNBOOK.md`

## Zasady architektoniczne

- RLS domyślnie aktywne,
- operacje krytyczne przez backend,
- brak hardcoded kolorów,
- sekrety nie wracają do klienta,
- projekt ma być bazą do rozbudowy.

## Runtime Bootstrap i DB Operations

Projekt korzysta z dodatkowej warstwy operacyjnej odpowiedzialnej za:

- runtime configuration aktywnego połączenia z Supabase,
- setup wizard przy pierwszym uruchomieniu,
- backup / restore,
- migracje do innej bazy Supabase lub self-hosted.

Docelowy template uruchomieniowy i release process są opisane w `docs/ops/`.

### Ważna zasada

Aktywna konfiguracja połączenia nie może być trzymana wyłącznie w DB.
Musi istnieć serwerowy runtime config, który pozwoli:

- uruchomić aplikację,
- wykryć brak połączenia,
- przejść przez setup wizard,
- zmienić aktywną bazę.

Runtime bootstrap jest obsługiwany przez endpointy:

- `GET /api/bootstrap/status`
- `POST /api/bootstrap/test-connection`
- `POST /api/bootstrap/initialize`

Sekret `service_role_key` jest szyfrowany i trzymany poza DB w pliku runtime config.
Klucz szyfrowania musi być ustawiony w env:

- `BOOTSTRAP_CONFIG_ENCRYPTION_KEY`

Minimalna wersja schematu może być kontrolowana przez:

- `BOOTSTRAP_MIN_SCHEMA_VERSION`

### Backup format

Backup jest archiwum zawierającym:

- manifest wersji,
- dump SQL,
- metadane migracji,
- dane potrzebne do odtworzenia storage lub ich manifest.

### Wersjonowanie backupów

Każdy backup powinien mieć:

- app_version,
- db_schema_version,
- backup_format_version,
- source_kind,
- compatibility metadata.
