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
