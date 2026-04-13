# CHANGELOG.md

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
