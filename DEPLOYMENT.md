# DEPLOYMENT.md

## Cel dokumentu
Opisać sposób wdrożenia Core Admin Panel jako stabilnego fundamentu dla kolejnych aplikacji.

## Środowisko produkcyjne
Projekt działa w trybie **fully self-hosted na VPS** z wykorzystaniem Docker Compose.
Nie ma zależności od Lovable Cloud, Supabase Cloud, Netlify ani Vercel.

Środowiska:
- local (dev)
- production (VPS, Docker)

## Architektura produkcyjna (VPS)

```
Browser
  └── nginx (Docker, /docker/admincore-frontend)
        ├── / → frontend static dist (/opt/admincore/frontend/dist)
        └── /api/* → admincore-api (Node.js, Docker)
                        ├── /api/bootstrap/*
                        ├── /api/backups/*
                        └── /api/migrations/*
              └── Supabase self-hosted (/docker/supabase, Docker Compose)
                        ├── Auth (GoTrue)
                        ├── DB (PostgreSQL)
                        ├── Storage (imgproxy + S3-compatible)
                        └── Edge Functions (Deno)
```

## Komponenty na VPS

| Komponent | Lokalizacja | Opis |
|-----------|-------------|------|
| Frontend dist | `/opt/admincore/frontend/dist` | Vite static build, podmieniane przez deploy.sh |
| Nginx | `/docker/admincore-frontend` (Docker) | Reverse proxy + serwuje frontend |
| API server | `admincore-api` (Docker container) | Node.js `server/`, endpointy `/api/*` |
| Supabase | `/docker/supabase` (Docker Compose) | Auth, DB, Storage, Edge Functions |
| Backupy | `./backups/` (persistent volume) | Lokalne archiwa backup |
| Skrypty ops | `/opt/admincore/scripts/` | apply-migrations.py i inne |

## Deploy

Wdrożenie uruchamiamy skryptem:
```bash
/opt/admincore/deploy.sh
```

Skrypt wykonuje kolejno:
1. `git pull origin main` — aktualizacja kodu,
2. `npm ci` — tylko jeśli zmienił się `package-lock.json`,
3. `npm run build` — build frontendu ze zmiennymi z `/opt/admincore/.env.build`,
4. podmiana `/opt/admincore/frontend/dist` (bez kasowania katalogu — Docker trzyma inode),
5. sync Edge Functions do `/docker/supabase/volumes/functions/` + restart kontenera `functions` jeśli były zmiany,
6. aplikacja nowych migracji (`scripts/apply-migrations.py`),
7. rebuild i restart `admincore-api` — tylko jeśli zmienił się katalog `server/`,
8. `nginx -s reload` — przeładowanie nginx bez downtime.

## Zmienne środowiskowe

### Build (frontend)
Plik: `/opt/admincore/.env.build` — wczytywany przez `deploy.sh` przed `npm run build`.

```
VITE_SUPABASE_URL=http://<vps-ip-or-domain>:<supabase-port>
VITE_SUPABASE_PUBLISHABLE_KEY=<anon-public-key>
VITE_SUPABASE_PROJECT_ID=<project-ref>
```

### Runtime (API server)
Ustawiany w konfiguracji Docker Compose kontenera `admincore-api`:

```
BOOTSTRAP_CONFIG_ENCRYPTION_KEY=<random-256-bit-hex>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
PORT=3001
```

## Kolejność pierwszego wdrożenia

### 1. Supabase self-hosted
- uruchomić Docker Compose Supabase w `/docker/supabase`,
- skonfigurować auth (Email, Google OAuth),
- skonfigurować storage buckets (branding, avatars, backups).

### 2. Migracje i seedy
- uruchomić wszystkie migracje z `supabase/migrations/` przez `scripts/apply-migrations.py`,
- zweryfikować że seed data została zaaplikowana (permissions, webhook_events, email_templates, system_modules, branding defaults).

### 3. Bootstrap administratora
- uruchomić setup wizard (`/setup`) lub ręcznie:
  - wywołać `POST /api/bootstrap/initialize` z mode `seed_default`,
  - podać dane pierwszego super_admina.

### 4. Konfiguracja API server
- skonfigurować `BOOTSTRAP_CONFIG_ENCRYPTION_KEY` w env kontenera,
- skonfigurować persistent volume dla `./backups/`,
- uruchomić kontener `admincore-api`.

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

## Wymagania infrastrukturalne

### Runtime Control Plane
- serwerowy runtime config (`BOOTSTRAP_CONFIG_ENCRYPTION_KEY`),
- persistent volume na backupy,
- endpointy operacyjne `/api/bootstrap/*`, `/api/backups/*`, `/api/migrations/*`.

### Persistent storage
- katalog na backupy (domyślnie `./backups/`),
- katalog tymczasowy na restore/migration jobs,
- rotacja i monitoring miejsca.

### Operacyjny rollout backup/restore
Przed włączeniem funkcji backup/restore:
- przetestować create backup,
- przetestować restore do testowej bazy,
- przetestować listę backupów w setup wizard,
- przetestować zgodność app_version i db_schema_version.
