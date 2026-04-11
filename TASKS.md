## Cel dokumentu
To jest backlog wykonawczy projektu Core Admin Panel z priorytetami, statusem i zależnościami.

## Legendy

### Priorytety
- P0 — krytyczne dla MVP
- P1 — ważne dla MVP
- P2 — po MVP lub rozszerzenie

### Statusy
- planned
- in_progress
- blocked
- done

## Dobór skills dla Codex w realizacji
Najczęściej używane skills w taskach:
- React + TypeScript
- React Router + guards
- Tailwind + shadcn/ui
- TanStack Query
- react-hook-form + zod
- Supabase Auth / DB / RLS / Storage
- Edge Functions / RPC
- RBAC / permission modeling
- security hardening
- migrations / seeds

## Epic 0 — Model domeny i bootstrap
Status: planned

### T0.1 Zdefiniować enumy i statusy kont
Priorytet: P0
Zależności: brak
- [ ] ustalić `app_role`
- [ ] ustalić `account_status`
- [ ] ustalić `notification_type`
- [ ] ustalić `audit_severity`

### T0.2 Zdefiniować seed data
Priorytet: P0
Zależności: T0.1
- [ ] przygotować role startowe
- [ ] przygotować permissions
- [ ] przygotować role_permissions
- [ ] przygotować webhook_events
- [ ] przygotować email_templates
- [ ] przygotować system_modules

### T0.3 Zdefiniować krytyczne reguły bezpieczeństwa
Priorytet: P0
Zależności: brak
- [ ] blokada utraty ostatniego super_admina
- [ ] blokada wyłączenia wszystkich login paths
- [ ] zasada maskowania sekretów
- [ ] zasada admin-only bypass dla maintenance mode

## Epic 1 — App Shell i Auth
Status: planned

### T1.1 Struktura aplikacji
Priorytet: P0
Zależności: T0.1
- [ ] przygotować foldery feature-based
- [ ] przygotować wspólne providers
- [ ] przygotować layout publiczny
- [ ] przygotować UserLayout
- [ ] przygotować AdminLayout

### T1.2 Routing i guards
Priorytet: P0
Zależności: T1.1
- [ ] zdefiniować route config
- [ ] wdrożyć ProtectedRoute
- [ ] wdrożyć requireAdmin
- [ ] wdrożyć onboarding guard
- [ ] wdrożyć maintenance guard

### T1.3 Auth flow
Priorytet: P0
Zależności: T1.2
- [ ] login
- [ ] register
- [ ] forgot password
- [ ] reset password
- [ ] logout
- [ ] Google OAuth
- [ ] MFA/TOTP

### T1.4 Onboarding
Priorytet: P0
Zależności: T1.3
- [ ] krok dane podstawowe
- [ ] krok avatar
- [ ] krok zakończenie
- [ ] zapis `onboarding_completed`
- [ ] redirect po zakończeniu

## Epic 2 — Reusable Infrastructure
Status: planned

### T2.1 Shared layout components
Priorytet: P0
Zależności: T1.1
- [ ] PageHeader
- [ ] Breadcrumbs
- [ ] Sidebar
- [ ] Toolbar actions
- [ ] Command menu / Ctrl+K

### T2.2 Shared state components
Priorytet: P0
Zależności: T1.1
- [ ] LoadingState
- [ ] EmptyState
- [ ] ErrorState
- [ ] StatusBadge
- [ ] ConfirmDialog

### T2.3 Shared access components
Priorytet: P0
Zależności: T1.2, T3.1
- [ ] PermissionGate
- [ ] route metadata
- [ ] central permission helpers

### T2.4 Shared table/form infrastructure
Priorytet: P0
Zależności: T1.1
- [ ] DataTable
- [ ] column config pattern
- [ ] filter bar
- [ ] bulk actions pattern
- [ ] reusable form sections
- [ ] central query keys

## Epic 3 — RBAC
Status: planned

### T3.1 Tabele i modele RBAC
Priorytet: P0
Zależności: T0.1
- [ ] `permissions`
- [ ] `role_permissions`
- [ ] `user_roles`

### T3.2 Backend checks dla RBAC
Priorytet: P0
Zależności: T3.1
- [ ] SQL helper `has_role`
- [ ] SQL helper `has_permission`
- [ ] SQL helper `is_admin`
- [ ] SQL helper `check_user_active`

### T3.3 Frontend access handling
Priorytet: P0
Zależności: T3.2
- [ ] `useUserRole`
- [ ] `usePermissions`
- [ ] admin navigation filtering
- [ ] action-level visibility

### T3.4 Safety rules dla ról i permissions
Priorytet: P0
Zależności: T3.2
- [ ] blokada self-lockout
- [ ] blokada utraty ostatniego super_admina
- [ ] audit log dla zmian ról
- [ ] confirm dialog dla krytycznych zmian

## Epic 4 — User Self-Service
Status: planned

### T4.1 Profile
Priorytet: P0
Zależności: T1.3
- [ ] tabela `profiles`
- [ ] własny profil
- [ ] edycja danych własnych
- [ ] upload avataru
- [ ] preferencje motywu

### T4.2 Settings użytkownika
Priorytet: P1
Zależności: T4.1
- [ ] ustawienia interfejsu
- [ ] preferencje powiadomień
- [ ] zmiana hasła
- [ ] placeholder pod sesje

### T4.3 Notifications i logs
Priorytet: P1
Zależności: T5.1
- [ ] lista powiadomień
- [ ] mark as read
- [ ] mark all as read
- [ ] widok logs użytkownika

### T4.4 About
Priorytet: P2
Zależności: T1.1
- [ ] wersja aplikacji
- [ ] podstawowe informacje systemowe
- [ ] linki pomocnicze

## Epic 5 — Audit i Notifications Infrastructure
Status: planned

### T5.1 Notification model i helper
Priorytet: P1
Zależności: T0.1
- [ ] tabela `notifications`
- [ ] helper `createNotification`
- [ ] typy powiadomień

### T5.2 Audit model i helper
Priorytet: P0
Zależności: T0.1
- [ ] tabela `audit_logs`
- [ ] helper `logAuditEvent`
- [ ] standard `action`
- [ ] standard `entity_type`

### T5.3 Audit log screen
Priorytet: P1
Zależności: T5.2, T2.4
- [ ] tabela logów
- [ ] filtry
- [ ] szczegóły JSON
- [ ] IP address
- [ ] severity badge

## Epic 6 — Admin Users
Status: planned

### T6.1 Edge Function `admin-users`
Priorytet: P0
Zależności: T3.2
- [ ] list users
- [ ] create user
- [ ] update user
- [ ] change status
- [ ] assign roles
- [ ] assign groups
- [ ] soft delete

### T6.2 Users list
Priorytet: P0
Zależności: T6.1, T2.4
- [ ] tabela użytkowników
- [ ] wyszukiwarka
- [ ] filtry
- [ ] sortowanie
- [ ] paginacja
- [ ] bulk actions

### T6.3 User details
Priorytet: P1
Zależności: T6.1
- [ ] profil
- [ ] role
- [ ] grupy
- [ ] aktywność
- [ ] status onboarding

### T6.4 CSV export
Priorytet: P1
Zależności: T6.2
- [ ] helper eksportu
- [ ] eksport zgodny z filtrami
- [ ] audit log eksportu

### T6.5 Walidacja status transitions
Priorytet: P0
Zależności: T6.1
- [ ] legalne przejścia statusów
- [ ] błędy dla mixed bulk actions
- [ ] obsługa `deleted`

## Epic 7 — Groups
Status: planned

### T7.1 Model groups
Priorytet: P1
Zależności: T0.1
- [ ] `groups`
- [ ] `user_groups`

### T7.2 Ekran groups
Priorytet: P1
Zależności: T7.1, T2.4
- [ ] lista grup
- [ ] create/edit
- [ ] deactivate
- [ ] przypisywanie użytkowników
- [ ] licznik członków

## Epic 8 — Branding i Themes
Status: planned

### T8.1 Branding settings
Priorytet: P1
Zależności: T2.1
- [ ] `branding_settings`
- [ ] global CSS variables
- [ ] upload assetów
- [ ] aktywna konfiguracja

### T8.2 Branding themes
Priorytet: P1
Zależności: T8.1
- [ ] `branding_themes`
- [ ] create/edit/delete
- [ ] activate theme
- [ ] walidacja `tokens_json`

### T8.3 Theme infrastructure
Priorytet: P1
Zależności: T8.1
- [ ] BrandingContext
- [ ] ThemeContext
- [ ] light/dark/system
- [ ] preview aktywnego motywu

## Epic 9 — System Settings
Status: planned

### T9.1 Company i app settings
Priorytet: P1
Zależności: T5.2
- [ ] `app_settings`
- [ ] company settings
- [ ] maintenance flags

### T9.2 Registration i auth providers
Priorytet: P1
Zależności: T3.2
- [ ] `registration_settings`
- [ ] `auth_providers`
- [ ] provider toggle
- [ ] MFA policy
- [ ] safety validations

### T9.3 SMTP
Priorytet: P1
Zależności: T5.2
- [ ] `smtp_settings`
- [ ] bezpieczny zapis sekretu
- [ ] maskowany odczyt
- [ ] test connection

### T9.4 Email templates
Priorytet: P1
Zależności: T9.3
- [ ] `email_templates`
- [ ] CRUD template
- [ ] preview
- [ ] walidacja placeholderów

### T9.5 Maintenance mode
Priorytet: P0
Zależności: T1.2, T9.1
- [ ] toggle maintenance
- [ ] komunikat dla użytkownika
- [ ] admin bypass
- [ ] audit log

## Epic 10 — Webhooks
Status: planned

### T10.1 Modele webhooków
Priorytet: P1
Zależności: T0.2
- [ ] `webhook_events`
- [ ] `webhooks`
- [ ] `webhook_logs`

### T10.2 Edge Function `dispatch-webhook`
Priorytet: P1
Zależności: T10.1
- [ ] HMAC signing
- [ ] timeout
- [ ] retry policy
- [ ] logowanie prób

### T10.3 UI webhooków
Priorytet: P1
Zależności: T10.1, T10.2
- [ ] CRUD endpointów
- [ ] aktywacja/dezaktywacja
- [ ] subscribed events
- [ ] test dispatch
- [ ] logi wywołań

## Epic 11 — Hardening i testy
Status: planned

### T11.1 Settings history
Priorytet: P1
Zależności: T9.1
- [ ] `setting_history`
- [ ] zapis poprzedniej i nowej wartości
- [ ] maskowanie pól wrażliwych

### T11.2 Testy RLS i permissions
Priorytet: P0
Zależności: T3.3
- [ ] self access tests
- [ ] admin access tests
- [ ] denied access tests
- [ ] audit access tests

### T11.3 Edge cases
Priorytet: P0
Zależności: T3.4, T9.2, T10.2
- [ ] admin odbiera sobie permission
- [ ] wyłączenie wszystkich providerów
- [ ] suspended user login
- [ ] active session podczas maintenance
- [ ] aktywny theme usuwany
- [ ] webhook target 500

### T11.4 Smoke tests
Priorytet: P0
Zależności: wszystkie kluczowe moduły MVP
- [ ] auth
- [ ] onboarding
- [ ] users
- [ ] roles
- [ ] settings
- [ ] maintenance
- [ ] webhook test
- [ ] SMTP test

## Epic 12 — Po MVP
Status: planned

### T12.1 System modules
Priorytet: P2
- [ ] `system_modules`
- [ ] ekran `/admin/modules`
- [ ] toggle widoczności modułów

### T12.2 Placeholder pod workspaces
Priorytet: P2
- [ ] model rozszerzalności
- [ ] notatki architektoniczne

### T12.3 Feature flags placeholder
Priorytet: P2
- [ ] struktura konfiguracyjna
- [ ] decyzja architektoniczna
