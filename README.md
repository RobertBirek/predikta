# README.md

## Core Admin Panel
Core Admin Panel to uniwersalny, polskojęzyczny rdzeń administracyjny dla przyszłych aplikacji SaaS.

## Po co ten projekt istnieje
Projekt ma skrócić start kolejnych produktów przez dostarczenie gotowego adminowego fundamentu:
- auth,
- onboarding,
- profile,
- role i permissions,
- settings,
- branding,
- audit log,
- users management,
- webhooki.

## Co zawiera MVP
- login / register / forgot / reset
- Google OAuth
- MFA/TOTP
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

## Czego nie zawiera teraz
- multi-tenant
- feature flags
- billing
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
- Supabase / Lovable Cloud

## Podział ról: Lovable i Codex

### Lovable
Odpowiada za:
- produkt,
- ekrany,
- układ,
- routing,
- nawigację,
- design system,
- UX,
- flow użytkownika.

### Codex
Odpowiada za:
- logikę,
- integracje,
- walidacje,
- bezpieczeństwo,
- testy,
- bugfixy,
- backend operations.

### Zasada
Codex nie zmienia UI i flow bez wyraźnej zgody. Lovable nie jest miejscem na szeroki backend refactor.

## Źródła prawdy
- Lovable Project Knowledge
- AGENTS.md
- PRD.md
- UX_UI_GUIDELINES.md
- DB_SCHEMA.md
- API.md
- SECURITY.md

## Docelowa struktura projektu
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
1. Skonfiguruj backend.
2. Uruchom migracje.
3. Dodaj seedy.
4. Utwórz pierwszego super_admina.
5. Połącz frontend z backendem.
6. Zweryfikuj auth, onboarding i panel admina.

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
