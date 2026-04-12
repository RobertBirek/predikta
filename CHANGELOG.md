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
