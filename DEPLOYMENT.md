# DEPLOYMENT.md

## Cel dokumentu
Opisać sposób wdrożenia Core Admin Panel jako stabilnego fundamentu dla kolejnych aplikacji.

## Środowiska
Minimalne środowiska:
- local
- staging / preview
- production

## Wymagane komponenty
- frontend aplikacji (Vite + React, serwowany statycznie),
- serwer Node.js (`server/`) obsługujący `/api/bootstrap/*`, `/api/backups/*`, `/api/migrations/*`,
- projekt Supabase / Lovable Cloud,
- database migrations,
- storage buckets,
- edge functions,
- auth providers,
- secrets i environment variables.

## Zmienne środowiskowe
Skopiuj `.env.example` do `.env` i uzupełnij:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<anon-public-key>
VITE_SUPABASE_PROJECT_ID=<project-ref>

# Wymagane dla server/ (bootstrap, backup, migration API)
BOOTSTRAP_CONFIG_ENCRYPTION_KEY=<random-256-bit-hex>
PORT=3001  # opcjonalne, domyślnie 3001
```

## Architektura wdrożenia

```
Browser
  └── Frontend (Vite static build / Lovable Cloud)
        └── Supabase (Auth, DB, RLS, Storage, Edge Functions)
        └── Server API (Node.js server/)
              ├── /api/bootstrap/*
              ├── /api/backups/*
              └── /api/migrations/*
```

### Frontend
Zbudowany jako statyczny bundle przez `npm run build`.
Może być hostowany na Lovable Cloud, Netlify, Vercel lub dowolnym CDN.

### Server API (`server/`)
Node.js HTTP server (Express-like) dostarczający API dla operacji wymagających
dostępu do systemu plików (backupy) i uprzywilejowanych operacji DB.
Wymaga dostępu do service_role key — **nie powinien być eksponowany publicznie bez auth**.

Uruchomienie:
```bash
node server/api-server.js
# lub
npx tsx server/api-server.ts
```

Wymagania serwera:
- Node.js 18+
- Persistent volume dla katalogu backupów
- Katalog tymczasowy dla restore/migration jobs
- Dostęp do SUPABASE_SERVICE_ROLE_KEY (tylko server-side, nigdy frontend)

## Kolejność wdrożenia

### 1. Infrastruktura backendowa
- utworzyć projekt Supabase,
- skonfigurować auth (Email, Google OAuth),
- skonfigurować storage buckets (branding, avatars, backups),
- wdrożyć schemat bazy (migracje),
- wdrożyć RLS,
- wdrożyć SQL helpers / RPC,
- wdrożyć edge functions (`admin-users`, `db-management`, `dispatch-webhook`, `test-smtp`).

### 2. Migracje i seedy
- uruchomić wszystkie migracje z `supabase/migrations/`,
- zweryfikować że seed data została zaaplikowana (permissions, webhook_events, email_templates, system_modules, branding defaults).

### 3. Bootstrap administratora
- uruchomić setup wizard (`/setup`) lub ręcznie:
  - wywołać `POST /api/bootstrap/initialize` z mode `seed_default`,
  - podać dane pierwszego super_admina.

### 4. Konfiguracja server/
- wdrożyć Node.js server na dedykowanym hoście lub jako sidecar,
- upewnić się że `/api/*` jest dostępne dla frontendu (CORS lub reverse proxy),
- skonfigurować BOOTSTRAP_CONFIG_ENCRYPTION_KEY w env serwera,
- skonfigurować persistent volume dla `./backups/`.

### 5. Weryfikacja połączeń
- sprawdzić że frontend łączy się z Supabase (anon key),
- sprawdzić że `/api/bootstrap/status` zwraca `ready`,
- sprawdzić że Edge Functions są wdrożone i dostępne.

### 6. Smoke tests po wdrożeniu
- login,
- register,
- onboarding,
- admin access,
- users CRUD,
- role update,
- maintenance mode,
- webhook test dispatch,
- SMTP test connection.

## Dodatkowe wymagania infrastrukturalne

### Runtime Control Plane
Do obsługi setup wizard, backupów i migracji wymagane są:
- serwerowy runtime config (BOOTSTRAP_CONFIG_ENCRYPTION_KEY),
- persistent volume na backupy,
- backend/worker do operacji dump/restore,
- endpointy operacyjne `/api/bootstrap/*`, `/api/backups/*`, `/api/migrations/*`.

### Persistent storage
Minimalnie:
- katalog na backupy (domyślnie `./backups/`),
- katalog tymczasowy na restore/migration jobs,
- rotacja i monitoring miejsca.

### Operacyjny rollout
Przed włączeniem funkcji backup/restore:
- przetestować create backup,
- przetestować restore do testowej bazy,
- przetestować listę backupów w setup wizard,
- przetestować zgodność app_version i db_schema_version.

### Migracja do self-hosted
Dodatkowo należy osobno zaplanować:
- storage objects,
- edge functions,
- auth provider settings,
- SMTP / env config,
- redirect URLs dla OAuth.
