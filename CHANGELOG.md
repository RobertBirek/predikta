# CHANGELOG.md

## [0.1.2-alpha] - Unreleased

### Added (Phase 2 hardening — 2026-04-19)
- migracje C-05/C-07: rename `branding_themes.color_data → tokens_json`, `webhooks.secret → secret_ref`
- migracje C-07: dodano `webhooks.timeout_seconds` (default 10) i `webhooks.retry_count` (default 3)
- migracja C-07: zdefiniowano funkcję trigger `normalize_webhook_secret_ref()` przenoszącą sekret do `vault.secrets` (UUID zapisany w `secret_ref`)
- migracja C-08: zdefiniowano funkcję trigger `audit_webhook_change()` do logowania zmian webhooków
- migracja C-08: zdefiniowano funkcję trigger `log_settings_change()` do historii zmian `app_settings`
- weryfikacja E2E zapisu brandingu (`tokens_json`) i webhooków (`secret_ref`) na produkcji

### Known gaps po Phase 2
- triggery (`normalize_webhook_secret_ref`, `audit_webhook_change`, `log_settings_change`) są ZDEFINIOWANE jako funkcje, ale **nie są podpięte** w `information_schema.triggers` — backlog Codex
- funkcje `get_smtp_password_for_runtime()`, `get_webhook_secret()`, `log_audit_event()` z planu C-03/C-07/C-08 NIE istnieją jeszcze w bazie
- tabela `setting_history` (zależna od triggera) nie istnieje
- tabele `webhook_events`, `migration_jobs`, `connection_profiles_meta`, `backup_catalog`, `restore_jobs`, `app_releases`, `system_modules`, `feature_flags`, `workspaces`, `workspace_memberships` nie istnieją
- policy `audit_logs INSERT` dla `authenticated` nadal aktywna (planowane C-03 jeszcze niezaaplikowane)

### Added
- pełna implementacja auth: login, register, forgot/reset password, Google OAuth, MFA/TOTP
- onboarding redirect po pierwszym logowaniu
- blokada logowania dla suspended/deleted userów
- komplet reusable components: PageHeader, DataTable, ConfirmDialog, PermissionGate, StatusBadge, EmptyState, LoadingState, ErrorState
- RBAC: tabele permissions, role_permissions, user_roles z pełnym enforcement
- self-lockout prevention — trigger prevent_last_super_admin_loss()
- trigger prevent_critical_permission_removal()
- user self-service: profile, avatar upload, settings, notifications, logs, about
- admin panel: users list, user details, status transitions, bulk operations, role/group assignment, CSV export
- groups: CRUD, member assignments
- audit log z IP tracking i pełnym logowaniem akcji krytycznych
- branding & themes: CSS variables, dark/light/system, asset upload, aktywacja theme
- system settings: app_settings, registration_settings, auth_providers, smtp_settings (vault), email_templates, maintenance mode
- webhooks: webhook_events catalog, dispatch-webhook Edge Function z HMAC, timeout, retry + exponential backoff
- runtime bootstrap: setup wizard, /api/bootstrap/status|test-connection|initialize
- backup/restore manager: backup_catalog, restore_jobs, preflight checks, compatibility checks, audit
- DB Migration Manager backend: migration_jobs, connection_profiles_meta, /api/migrations/* endpoints
- React Error Boundaries dla sekcji admin i user
- 18 testów (9 security P0, 6 backup preflight, 2 bootstrap, 1 example)
- .env.example dla onboardingu deweloperów

### Changed
- webhook_events: oddzielna tabela katalogu event codes (wcześniej inline w dispatch-webhook)
- dispatch-webhook: retry z exponential backoff, attempt_number w webhook_logs
- test-smtp: rozszerzony o pełne SMTP handshake (EHLO/AUTH)
- db-management Edge Function: preflight checks przed import-data
- audit_logs RLS: usunięto client INSERT policy — wymagany service role
- nazwy kolumn częściowo ujednolicone z DB_SCHEMA.md: `secret_ref` i `tokens_json` zaaplikowane (Phase 2). `setting_history` jako tabela nadal nie istnieje.

### Security
- cofnięto client INSERT policy na audit_logs — tylko service role może zapisywać
- webhook secret przechowywany w vault (wzorzec jak SMTP password)
- 9 testów bezpieczeństwa z SECURITY.md: RLS isolation, suspended/deleted block, last super_admin, provider safety, secret masking, maintenance mode bypass

### Fixed
- ESLint errors: zbędne escape chars w server/backups/service.ts i src/lib/backupsApi.ts
- unused eslint-disable directive w server/api-server.ts
- useEffect missing dependencies w ColorPicker.tsx i SetupWizardPage.tsx

---

## [0.1.1-alpha] - Unreleased

### Added
- projekt modułu Runtime Bootstrap dla konfiguracji połączenia z Supabase,
- projekt setup wizarda uruchamianego przy braku poprawnej konfiguracji DB,
- projekt Backup / Restore Manager z wersjonowaniem backupów,
- projekt DB Migration Manager dla migracji do managed i self-hosted Supabase,
- model backup compatibility oparty o app_version i db_schema_version.

### Security
- dodano zasady maskowania runtime connection secrets,
- dodano preflight i compatibility checks dla restore i migracji,
- dodano wymagania audit log dla operacji DB.

---

## [0.1.0-alpha] - Unreleased

### Added
- definicja produktu Core Admin Panel jako platformowego startera
- jawny kontrakt Lovable / Codex
- zakres MVP obejmujący auth, user area, admin area, RBAC, audit, branding i settings
- model danych dla users, roles, permissions, groups, notifications, settings, webhooków i themes
- zasady reusable infrastructure
- zasady bezpieczeństwa i RLS
- plan etapów i backlog z ownerami

### Changed
- doprecyzowano podział odpowiedzialności między warstwą produktu i implementacji
- doprecyzowano obszary chronione przed zmianami Codex
- doprecyzowano model statusów użytkownika
- doprecyzowano safety rules dla auth providers i super_admin

### Security
- dodano krytyczne reguły nieprzekraczalne
- dodano zasady maskowania sekretów
- dodano self-lockout prevention
- dodano wymóg backend validation dla akcji krytycznych

### Planned
- app shell
- auth i onboarding
- RBAC
- admin users
- groups
- audit
- settings
- webhooks
- hardening
