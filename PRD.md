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

## Zarządzanie bazą danych

### Cel
Dodać operacyjne zarządzanie połączeniem z Supabase, backupami, restore i migracją do innej bazy Supabase lub self-hosted Supabase.

### Zakres
- setup wizard przy pierwszym uruchomieniu lub przy błędnej konfiguracji runtime DB,
- backup / restore center,
- wersjonowanie backupów po app_version i db_schema_version,
- migracja do innego projektu Supabase,
- migracja do self-hosted Supabase. ✅ (zrealizowane — projekt działa na self-hosted VPS)

### Status infrastruktury
- Self-hosted Supabase: ✅ done
- Lovable Supabase Cloud: nie używany
- Dalszy rozwój jest neutralny wobec przyszłych instancji — dokumentacja nie może zawierać założeń specyficznych dla jednej instancji, poza przykładami oznaczonymi jako przykład.

### Reguły biznesowe
- aplikacja nie uruchamia głównego UI, jeśli runtime DB nie jest poprawnie skonfigurowane,
- backup jest wersjonowanym artefaktem aplikacji,
- backup domyślny jest przypisywany do wersji lub zakresu wersji aplikacji,
- restore bez zgodności wersji wymaga jawnego ostrzeżenia lub blokady,
- migracja do innej bazy jest procesem jobowym z preflight check.

### Kryteria akceptacji
- przy braku konfiguracji uruchamia się setup wizard,
- przy poprawnej konfiguracji aplikacja uruchamia się normalnie,
- administrator widzi listę backupów i może wykonać create, restore, delete, download, set_default,
- setup wizard widzi backupi kompatybilne z aktualną wersją aplikacji,
- migracja do innej bazy przechodzi przez walidację i status joba.
