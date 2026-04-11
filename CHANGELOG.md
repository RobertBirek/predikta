Ten plik powinien być prowadzony w duchu Keep a Changelog.

## [0.1.0-alpha] - Unreleased

### Added
- definicja produktu Core Admin Panel jako platformowego startera,
- zakres MVP obejmujący auth, user area, admin area, RBAC, audit, branding i settings,
- model danych dla users, roles, permissions, groups, notifications, settings, webhooków i themes,
- założenia RLS i zasad bezpieczeństwa,
- dokumenty operacyjne projektu,
- plan etapów realizacji,
- backlog wykonawczy z priorytetami,
- zasady UX/UI dla admin panelu,
- wymagania deploymentowe.

### Changed
- doprecyzowano różnicę między MVP, poza MVP i non-goals,
- doprecyzowano model statusów użytkownika,
- doprecyzowano zasady reusable infrastructure,
- doprecyzowano wymagania dla settings, SMTP i webhooków.

### Security
- dodano krytyczne reguły nieprzekraczalne,
- dodano zasady maskowania sekretów,
- dodano zasady ochrony ostatniego super_admina,
- dodano testy bezpieczeństwa dla MVP,
- doprecyzowano wymagania RLS i backend checks.
