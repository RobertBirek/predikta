# PRD Predikta

## Nazwa produktu

Predikta

## Typ produktu

Platforma analityczno-statystyczna z modułami domenowymi.

## Cel produktu

Dostarczyć własną platformę do budowy modułów analitycznych opartych o dane historyczne, modele AI, dzienniki użytkownika i bezpieczne operacje administracyjne.

## Problem

Produkty oparte o dane historyczne potrzebują dwóch warstw jednocześnie:

- bezpiecznego foundation operacyjnego,
- modułów domenowych z własnym modelem analitycznym.

Budowanie obu warstw od zera w każdej iteracji wydłuża development i zwiększa ryzyko niespójności.

## Główne grupy użytkowników

### Super Admin

Pełna kontrola nad systemem, settings, auth, bezpieczeństwem i webhookami.

### Admin

Zarządzanie użytkownikami, grupami, rolami i wybranymi obszarami systemu zgodnie z permissionami.

### User

Dostęp tylko do własnej strefy użytkownika.

## Zakres MVP

### Platform Core

- auth
- profile
- role i permissions
- audit log
- admin settings
- AI Providers
- backup / restore / migrations

### Pierwszy moduł domenowy (`domains/draws`)

- analiza losowań
- historia wyników
- statystyki i snapshoty
- generator zestawów z disclaimerem
- dziennik użytkownika
- import i synchronizacja danych
- AI explanations w modelu edukacyjnym

## Poza MVP

- multi-tenant / workspaces
- feature flags
- impersonation
- enterprise SSO
- billing
- advanced analytics

## Non-goals

- brak afiliacji z operatorami gier,
- brak użycia marek operatorów jako struktury produktu,
- brak sprzedaży kuponów, stawek i wypłat,
- brak komunikacji sugerującej wyższą skuteczność lub gwarancję wyniku.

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

- Platform Core działa stabilnie jako foundation dla kolejnych modułów domenowych,
- `domains/draws` dostarcza czytelne analizy i narzędzia edukacyjne bez naruszania granic produktu,
- auth i RBAC działają stabilnie,
- settings są bezpieczne i konfigurowalne,
- UI jest spójne i rozwijalne.

## Zakres odpowiedzialności developerskiej

- produkt, UI, ekrany, układ, nawigacja, design system, flow
- implementacja logiki, integracje, walidacje, bezpieczeństwo, testy, backend contracts

Wszystkie warstwy są realizowane w ramach jednego procesu developerskiego.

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
- Supabase Cloud: nie używany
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
