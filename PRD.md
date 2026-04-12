# PRD.md

## Nazwa produktu
Core Admin Panel

## Typ produktu
Platformowy rdzeń administracyjny dla przyszłych aplikacji SaaS.

## Cel produktu
Dostarczyć gotowy fundament z auth, profile, onboardingiem, RBAC, settings, brandingiem, audytem i adminem, aby kolejne aplikacje nie musiały budować tych elementów od zera.

## Problem
Nowe aplikacje powtarzają te same moduły operacyjne:
- logowanie,
- profile,
- role,
- audit,
- settings,
- zarządzanie użytkownikami.

To wydłuża development i zwiększa niespójność.

## Główne grupy użytkowników

### Super Admin
Pełna kontrola nad systemem, settings, auth, bezpieczeństwem i webhookami.

### Admin
Zarządzanie użytkownikami, grupami, rolami i wybranymi obszarami systemu zgodnie z permissionami.

### User
Dostęp tylko do własnej strefy użytkownika.

## Zakres MVP

### Auth
- login
- register
- forgot password
- reset password
- Google OAuth
- MFA/TOTP

### User Area
- dashboard
- profile
- settings
- notifications
- logs
- about
- onboarding

### Admin Area
- admin dashboard
- users
- user details
- groups
- roles i permissions
- audit log
- system settings

### System Settings
- company
- branding
- branding themes
- SMTP
- email templates
- auth providers
- registration settings
- maintenance mode
- webhooks

## Poza MVP
- multi-tenant / workspaces
- feature flags
- impersonation
- enterprise SSO
- billing
- advanced analytics

## Nie robimy teraz
- pełnego multi-tenant
- pełnego billing
- support impersonation
- publicznego API dla klientów zewnętrznych
- enterprise IAM

## Statusy użytkownika
- active
- inactive
- suspended
- invited
- deleted

## Główne reguły biznesowe
- onboarding jest wymagany po pierwszym logowaniu,
- user ma dostęp tylko do własnych danych,
- admin działa w granicach permissionów,
- maintenance mode blokuje non-adminów,
- sekrety nie są odczytywalne po zapisaniu,
- zmiany krytyczne są audytowane,
- nie można utracić ostatniego super_admina,
- nie można wyłączyć wszystkich bezpiecznych ścieżek logowania.

## Kryteria sukcesu
- projekt nadaje się do użycia jako starter dla nowych aplikacji,
- auth i RBAC działają stabilnie,
- settings są bezpieczne i konfigurowalne,
- admin potrafi zarządzać użytkownikami bez ingerencji w kod,
- UI jest spójne i rozwijalne.

## Kontrakt Lovable / Codex

### Lovable
- produkt
- UI
- ekrany
- układ
- nawigacja
- design system
- flow

### Codex
- implementacja logiki
- integracje
- walidacje
- bezpieczeństwo
- testy
- backend contracts

### Ograniczenie
Codex nie zmienia UX, układu, routingu i design systemu bez wyraźnej zgody.

## Ryzyka produktowe
- zbyt szeroki MVP,
- zbyt skomplikowany panel na starcie,
- nieczytelne ustawienia krytyczne,
- chaos w permissions.

## Ryzyka techniczne
- niespójność UI guards i backend checks,
- wyciek sekretów,
- błędne RLS,
- self-lockout admina,
- późniejsza trudność rozbudowy pod workspaces.
