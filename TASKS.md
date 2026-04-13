# TASKS.md

## Legendy
Priorytety:
- P0 — krytyczne dla MVP
- P1 — ważne dla MVP
- P2 — po MVP

Statusy:
- planned
- in_progress
- blocked
- done

## Zasada właściciela zadania
Każde zadanie ma owner:
- Lovable
- Codex
- Shared

## Epic 0 — Fundament domeny
Status: planned

- [ ] P0 | Shared | Zdefiniować statusy użytkownika
- [ ] P0 | Shared | Zdefiniować role i permissiony
- [ ] P0 | Shared | Ustalić krytyczne safety rules
- [ ] P0 | Codex | Przygotować seed data
- [ ] P0 | Shared | Uzgodnić granice Lovable / Codex

## Epic 1 — App Shell
Status: planned

- [ ] P0 | Lovable | Zaprojektować layout publiczny
- [ ] P0 | Lovable | Zaprojektować UserLayout
- [ ] P0 | Lovable | Zaprojektować AdminLayout
- [ ] P0 | Lovable | Ułożyć sidebar i breadcrumbs
- [ ] P0 | Lovable | Zdefiniować page structure
- [ ] P0 | Codex | Wdrożyć routing i guards bez zmiany UX

## Epic 2 — Auth i onboarding
Status: planned

- [ ] P0 | Lovable | Dopracować flow auth i onboarding
- [ ] P0 | Codex | Wdrożyć login/register/forgot/reset
- [ ] P0 | Codex | Wdrożyć Google OAuth
- [ ] P0 | Codex | Wdrożyć MFA/TOTP
- [ ] P0 | Codex | Wdrożyć onboarding redirect
- [ ] P0 | Codex | Zablokować suspended/deleted user

## Epic 3 — Reusable infrastructure
Status: planned

- [ ] P0 | Lovable | Zaprojektować PageHeader
- [ ] P0 | Lovable | Zaprojektować DataTable pattern
- [ ] P0 | Lovable | Zaprojektować ConfirmDialog
- [ ] P0 | Lovable | Zaprojektować StatusBadge
- [ ] P0 | Lovable | Zaprojektować Empty/Loading/Error states
- [ ] P0 | Codex | Wdrożyć reusable components bez zmiany design systemu

## Epic 4 — RBAC
Status: planned

- [ ] P0 | Lovable | Zaprojektować ekran roles i permission matrix
- [ ] P0 | Codex | Wdrożyć `permissions`
- [ ] P0 | Codex | Wdrożyć `role_permissions`
- [ ] P0 | Codex | Wdrożyć `user_roles`
- [ ] P0 | Codex | Dodać permission checks
- [ ] P0 | Codex | Dodać self-lockout prevention
- [ ] P0 | Codex | Dodać audit log zmian ról

## Epic 5 — User self-service
Status: planned

- [ ] P0 | Lovable | Ułożyć profile page
- [ ] P0 | Lovable | Ułożyć settings page
- [ ] P1 | Lovable | Ułożyć notifications page
- [ ] P1 | Lovable | Ułożyć logs page
- [ ] P2 | Lovable | Ułożyć about page
- [ ] P0 | Codex | Wdrożyć `profiles`
- [ ] P0 | Codex | Wdrożyć avatar upload
- [ ] P1 | Codex | Wdrożyć user settings logic
- [ ] P1 | Codex | Wdrożyć notifications logic

## Epic 6 — Admin Users
Status: planned

- [ ] P0 | Lovable | Zaprojektować users list
- [ ] P1 | Lovable | Zaprojektować user details
- [ ] P0 | Codex | Wdrożyć edge function `admin-users`
- [ ] P0 | Codex | Wdrożyć users list backend
- [ ] P0 | Codex | Wdrożyć change status flow
- [ ] P0 | Codex | Wdrożyć role assignment
- [ ] P0 | Codex | Wdrożyć group assignment
- [ ] P1 | Codex | Wdrożyć CSV export
- [ ] P0 | Codex | Dodać audit log dla akcji users

## Epic 7 — Groups
Status: planned

- [ ] P1 | Lovable | Zaprojektować groups screen
- [ ] P1 | Codex | Wdrożyć `groups`
- [ ] P1 | Codex | Wdrożyć `user_groups`
- [ ] P1 | Codex | Wdrożyć CRUD groups
- [ ] P1 | Codex | Wdrożyć member assignments

## Epic 8 — Audit
Status: planned

- [ ] P1 | Lovable | Zaprojektować audit log screen
- [ ] P0 | Codex | Wdrożyć `audit_logs`
- [ ] P0 | Codex | Wdrożyć `logAuditEvent()`
- [ ] P1 | Codex | Wdrożyć filtrowanie i szczegóły

## Epic 9 — Branding i themes
Status: planned

- [ ] P1 | Lovable | Zaprojektować branding screen
- [ ] P1 | Lovable | Zaprojektować themes flow
- [ ] P1 | Codex | Wdrożyć `branding_settings`
- [ ] P1 | Codex | Wdrożyć `branding_themes`
- [ ] P1 | Codex | Wdrożyć asset upload
- [ ] P1 | Codex | Wdrożyć aktywację theme

## Epic 10 — System Settings
Status: planned

- [ ] P1 | Lovable | Ułożyć sekcje settings
- [ ] P1 | Codex | Wdrożyć `app_settings`
- [ ] P1 | Codex | Wdrożyć `registration_settings`
- [ ] P1 | Codex | Wdrożyć `auth_providers`
- [ ] P1 | Codex | Wdrożyć `smtp_settings`
- [ ] P1 | Codex | Wdrożyć `email_templates`
- [ ] P0 | Codex | Wdrożyć maintenance mode
- [ ] P0 | Codex | Dodać safety validations providerów i maintenance

## Epic 11 — Webhooks
Status: planned

- [ ] P1 | Lovable | Zaprojektować webhooks screen
- [ ] P1 | Lovable | Zaprojektować webhook logs view
- [ ] P1 | Codex | Wdrożyć `webhook_events`
- [ ] P1 | Codex | Wdrożyć `webhooks`
- [ ] P1 | Codex | Wdrożyć `webhook_logs`
- [ ] P1 | Codex | Wdrożyć `dispatch-webhook`
- [ ] P1 | Codex | Dodać HMAC, timeout, retry

## Epic 12 — Hardening
Status: planned

- [ ] P0 | Codex | Testy RLS
- [ ] P0 | Codex | Testy permissions
- [ ] P0 | Codex | Last super_admin protection
- [ ] P0 | Codex | Login provider safety
- [ ] P0 | Codex | Secret masking
- [ ] P0 | Codex | Mixed bulk actions validation
- [ ] P0 | Codex | Smoke tests kluczowych flow

## Epic 13 — Po MVP
Status: planned

- [ ] P2 | Lovable | Zaprojektować `/admin/modules`
- [ ] P2 | Codex | Wdrożyć `system_modules`
- [ ] P2 | Shared | Przygotować placeholder pod workspaces
- [ ] P2 | Shared | Przygotować placeholder pod feature flags

## Epic 14 — Runtime Bootstrap
Status: planned

- [ ] P0 | Lovable | Zaprojektować setup wizard dla konfiguracji DB
- [ ] P0 | Codex | Dodać `GET /api/bootstrap/status`
- [ ] P0 | Codex | Dodać `POST /api/bootstrap/test-connection`
- [ ] P0 | Codex | Dodać `POST /api/bootstrap/initialize`
- [ ] P0 | Codex | Dodać serwerowy runtime config
- [ ] P0 | Codex | Dodać walidację zgodności schematu i wersji aplikacji

## Epic 15 — Backup / Restore Manager
Status: planned

- [ ] P1 | Lovable | Zaprojektować ekran listy backupów
- [ ] P1 | Lovable | Zaprojektować ekran szczegółów backupu
- [ ] P1 | Lovable | Zaprojektować restore flow
- [ ] P0 | Codex | Dodać backup manifest i lokalny katalog backupów
- [ ] P0 | Codex | Dodać create backup
- [ ] P0 | Codex | Dodać list backups
- [ ] P0 | Codex | Dodać restore backup
- [ ] P0 | Codex | Dodać set_default
- [ ] P0 | Codex | Dodać compatibility checks
- [ ] P0 | Codex | Dodać restore jobs i audit log

## Epic 16 — DB Migration Manager
Status: planned

- [ ] P1 | Lovable | Zaprojektować ekran migracji DB
- [ ] P1 | Lovable | Zaprojektować ekran statusów migration jobs
- [ ] P0 | Codex | Dodać profile połączeń docelowych
- [ ] P0 | Codex | Dodać migration preflight
- [ ] P0 | Codex | Dodać export/restore pipeline
- [ ] P0 | Codex | Dodać storage sync step
- [ ] P0 | Codex | Dodać cutover aktywnego runtime profile
- [ ] P0 | Codex | Dodać post-check i rollback guidance
