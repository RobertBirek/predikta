## Core Admin Panel

Core Admin Panel to uniwersalny, polskojęzyczny rdzeń administracyjny dla przyszłych aplikacji SaaS.

[Informacja od użytkownika] Projekt ma być wstępem dla przyszłych aplikacji.

[Rekomendacja] Traktuj ten projekt jako starter platformowy z gotowym auth, RBAC, settings, brandingiem, audit logiem, zarządzaniem użytkownikami i infrastrukturą UI.

## Co to jest
To baza do budowy kolejnych aplikacji, która dostarcza:
- auth,
- onboarding,
- profile użytkowników,
- role i permissions,
- grupy,
- audit log,
- notifications,
- branding i motywy,
- ustawienia systemowe,
- webhooki,
- panel admina,
- reusable infrastructure.

## Czym ten projekt nie jest
W obecnym MVP projekt nie jest:
- pełnym systemem multi-tenant,
- systemem billingowym,
- enterprise SSO platformą,
- gotowym CRM,
- gotowym CMS-em,
- produktem z rozbudowaną analityką biznesową.

## Zakres MVP
- login / register / forgot password / reset password,
- Google OAuth,
- MFA/TOTP,
- onboarding po pierwszym logowaniu,
- user dashboard,
- profile i settings użytkownika,
- notifications,
- logs,
- admin dashboard,
- users,
- groups,
- roles i permissions,
- audit log,
- branding i theme templates,
- SMTP i email templates,
- auth providers,
- registration settings,
- maintenance mode,
- webhooks i webhook logs.

## Poza MVP
- multi-tenant / workspaces,
- feature flags,
- impersonation,
- enterprise SSO,
- billing,
- zaawansowane raporty,
- rozbudowany monitoring i alerting.

## Architektura w skrócie

### Frontend
- React
- Vite
- TypeScript
- Tailwind CSS
- shadcn/ui
- React Router
- TanStack Query
- react-hook-form
- zod

### Backend
- Supabase / Lovable Cloud
- Auth
- PostgreSQL
- RLS
- Storage
- RPC
- Edge Functions

### Główne moduły
- auth
- user self-service
- admin operations
- system settings
- branding
- platform services

## Kluczowe zasady architektoniczne
- UI w całości po polsku.
- Brak hardcoded kolorów.
- Wszystkie kolory i motywy przez semantic tokens i CSS variables.
- Operacje krytyczne nie mogą działać wyłącznie po stronie klienta.
- RLS jest domyślnie aktywne.
- Sekrety nie są odczytywalne po zapisaniu.
- Projekt ma być łatwy do rozszerzania o kolejne moduły.

## Struktura projektu
Docelowy podział:
- `src/app` — shell aplikacji, routing, providers
- `src/features/auth`
- `src/features/profile`
- `src/features/notifications`
- `src/features/admin-users`
- `src/features/admin-groups`
- `src/features/admin-roles`
- `src/features/admin-settings`
- `src/features/branding`
- `src/features/audit`
- `src/components/shared`
- `src/lib`
- `src/hooks`
- `supabase/functions`
- `supabase/migrations`

## Quick start lokalny
1. Skonfiguruj środowisko frontendowe i backendowe.
2. Ustaw zmienne środowiskowe.
3. Uruchom migracje bazy.
4. Uruchom seedy dla ról, permissions i ustawień startowych.
5. Skonfiguruj początkowego super_admina.
6. Uruchom aplikację lokalnie.
7. Zweryfikuj flow loginu, onboarding i panel admina.

## Wymagane obszary konfiguracji
- URL backendu / Supabase,
- klucze publiczne klienta,
- redirect URLs dla auth,
- konfiguracja Google OAuth,
- sekrety SMTP,
- sekrety webhooków,
- storage buckets.

## Seed data wymagane na start
- role startowe,
- permissions,
- role_permissions,
- webhook_events,
- email_templates,
- system_modules,
- branding defaults,
- registration defaults.

## Jak używać tego projektu jako startera dla kolejnych aplikacji
1. Zachowaj rdzeń auth / profile / roles / settings.
2. Dodaj nowe moduły jako osobne feature folders.
3. Rejestruj nowe moduły w nawigacji i w `system_modules`.
4. Dodawaj permissiony do nowych obszarów zamiast obchodzić istniejący RBAC.
5. Korzystaj ze wspólnych komponentów: DataTable, PageHeader, ConfirmDialog, PermissionGate, StatusBadge.
6. Nie duplikuj logiki settings i security w nowych modułach.

## Priorytety rozwoju
1. bezpieczeństwo i access control,
2. users / groups / roles / audit,
3. settings i branding,
4. reusable infrastructure,
5. hardening i przygotowanie pod przyszłe moduły.

## Dokumenty powiązane
- AGENTS.md
- SKILLS.md
- PLAN.md
- PRD.md
- TASKS.md
- DB_SCHEMA.md
- API.md
- UX_UI_GUIDELINES.md
- SECURITY.md
- DEPLOYMENT.md
- CHANGELOG.md
