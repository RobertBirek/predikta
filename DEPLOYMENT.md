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

---

## Konfiguracja Google OAuth (self-hosted)

### Wymagania wstępne
Google OAuth wymaga rejestracji aplikacji w Google Cloud Console i skonfigurowania
zmiennych środowiskowych kontenera GoTrue. Sekrety OAuth **NIE są przechowywane w bazie danych**
— trafiają wyłącznie do env kontenera `auth` (GoTrue).

### Zmienne środowiskowe GoTrue
Dodaj do konfiguracji kontenera `auth` w Docker Compose Supabase (`/docker/supabase`):

```
GOTRUE_EXTERNAL_GOOGLE_ENABLED=true
GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=<twoje-client-id>.apps.googleusercontent.com
GOTRUE_EXTERNAL_GOOGLE_SECRET=<twój-client-secret>
GOTRUE_SITE_URL=https://<twoja-domena>
GOTRUE_URI_ALLOW_LIST=https://<twoja-domena>/dashboard
```

### Callback URL do rejestracji w Google Cloud Console
```
https://<SUPABASE_URL>/auth/v1/callback
```
Wartość dostępna w **Panelu Admina → Ustawienia → Autoryzacja** przy dostawcy Google (przycisk kopiowania).

### Procedura konfiguracji krok po kroku
1. Utwórz projekt w [Google Cloud Console](https://console.cloud.google.com/).
2. Włącz **Google Identity** (dawniej Google+ API).
3. W sekcji "Credentials" utwórz **OAuth 2.0 Client ID** (typ: _Web application_).
4. W polu "Authorized redirect URIs" dodaj: `https://<SUPABASE_URL>/auth/v1/callback`
5. Skopiuj **Client ID** i **Client Secret**.
6. Ustaw zmienne GoTrue (patrz wyżej) i zrestartuj kontener `auth`:
   ```bash
   cd /docker/supabase && docker compose restart auth
   ```
7. W **Panelu Admina → Ustawienia → Autoryzacja** włącz dostawcę _google_ przełącznikiem.
8. Na stronie logowania pojawi się przycisk „Zaloguj przez Google" — przetestuj flow.

### Troubleshooting
| Problem | Przyczyna | Rozwiązanie |
|---|---|---|
| Przycisk Google nie pojawia się | Dostawca wyłączony w panelu lub brak migracji | Sprawdź toggle w Autoryzacja; zastosuj migrację `20260519120000_*` |
| `redirect_uri_mismatch` | Callback URL w Google Console nie pasuje | URI musi być dokładnie `https://<SUPABASE_URL>/auth/v1/callback` |
| Komunikat błędu na stronie logowania | GoTrue zwrócił błąd OAuth (np. anulowanie) | Widoczny jako toast — szczegóły w parametrze `?error=` URL |
| Profil nie tworzony po OAuth | Brak triggera `on_auth_user_created` | Sprawdź migrację `20260402114733_*` (trigger `handle_new_user`) |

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
