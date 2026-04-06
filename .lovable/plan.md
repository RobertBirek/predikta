

## Przegląd aktualnego stanu projektu

Projekt to kompletny panel administracyjny SaaS z:
- Autentykacją (email/hasło, Google OAuth, reset hasła, MFA/TOTP)
- Strefą użytkownika (dashboard, profil, ustawienia, powiadomienia, logi, o aplikacji)
- Panelem admina (użytkownicy CRUD, grupy, role, audit log, wykresy, eksport CSV)
- Ustawieniami admina (firma, branding z motywami, SMTP, szablony email, auth providers, rejestracja)
- Bezpieczeństwem (RLS, RBAC, ochrona tras)

## Rekomendowane zmiany i rozbudowa

### Priorytet wysoki — poprawa jakości istniejących elementów

**1. Granularne uprawnienia (permissions)**
Strona ról (`AdminRolesPage`) jest statyczna — wyświetla tylko 3 karty z opisem. Warto dodać tabelę `permissions` i `role_permissions`, aby admin mógł definiować, co każda rola może robić (np. "zarządzaj użytkownikami", "edytuj ustawienia", "eksportuj dane"). Sprawdzanie uprawnień w kodzie zamiast prostego `isAdmin`.

**2. Wyszukiwarka globalna (Command Palette)**
Dodanie Cmd+K / Ctrl+K z listą szybkich akcji i nawigacji — przejdź do profilu, ustawień, admina, wyszukaj użytkownika. Wykorzystanie istniejącego komponentu `Command` z shadcn.

**3. Breadcrumbs nawigacyjne**
Komponent breadcrumbs jest zaimportowany w projekcie ale nie używany. Dodanie go do layoutów (UserLayout/AdminLayout) poprawi orientację w nawigacji.

### Priorytet średni — nowe funkcjonalności

**4. Strona "Moje konto" — eksport danych (RODO/GDPR)**
Przycisk na stronie ustawień pozwalający użytkownikowi pobrać wszystkie swoje dane (profil, grupy, logi) jako JSON/CSV. Ważne dla compliance z RODO.

**5. Zarządzanie sesjami admina — podgląd aktywnych sesji użytkowników**
W panelu admina: widok kto jest aktualnie zalogowany, możliwość wymuszenia wylogowania konkretnego użytkownika. Wymaga śledzenia sesji w osobnej tabeli.

**6. Masowe akcje na użytkownikach**
Na liście użytkowników w adminie: zaznaczanie checkboxami + akcje zbiorcze (aktywuj, dezaktywuj, przypisz do grupy, zmień rolę). Oszczędza czas przy zarządzaniu wieloma kontami.

**7. Webhook / integracje**
Strona w ustawieniach admina do konfiguracji webhooków — np. powiadom zewnętrzny system przy rejestracji nowego użytkownika lub zmianie roli. Tabela `webhooks` (url, events, secret, is_active).

### Priorytet niski — polish i UX

**8. Onboarding nowego użytkownika**
Wizard po pierwszym logowaniu — uzupełnij profil, ustaw avatar, zapoznaj się z funkcjami. Flaga `onboarding_completed` w profilu.

**9. Tryb konserwacji (maintenance mode)**
Przełącznik w ustawieniach admina, który blokuje dostęp użytkownikom (poza adminami) i wyświetla stronę "Serwis tymczasowo niedostępny".

**10. Ulepszenie dashboardu admina**
Dodanie wykresu logowań w czasie (obok rejestracji), karty z użytkownikami online (sesje aktywne w ostatnich 15 min), wykres aktywności audit logów.

## Sugerowana kolejność implementacji

| Krok | Funkcja | Nakład pracy |
|------|---------|-------------|
| 1 | Breadcrumbs nawigacyjne | Mały |
| 2 | Wyszukiwarka globalna (Cmd+K) | Średni |
| 3 | Masowe akcje na użytkownikach | Średni |
| 4 | Eksport danych użytkownika (RODO) | Mały |
| 5 | Onboarding wizard | Średni |
| 6 | Granularne uprawnienia | Duży |
| 7 | Tryb konserwacji | Mały |
| 8 | Webhooks / integracje | Duży |

## Techniczne szczegóły

- **Breadcrumbs**: Komponent `src/components/ui/breadcrumb.tsx` istnieje — wymaga integracji w layoutach z parsowaniem `location.pathname`
- **Command Palette**: `src/components/ui/command.tsx` istnieje — nowy komponent `GlobalSearch` z dialogiem, hookiem `useHotkeys` (Cmd+K) i listą tras/akcji
- **Permissions**: Nowe tabele `permissions` i `role_permissions` + funkcja `has_permission()` security definer, migracja RLS
- **RODO export**: Edge function zbierająca dane z `profiles`, `user_groups`, `audit_logs`, `notifications` i zwracająca JSON
- **Masowe akcje**: Checkboxy w `AdminUsersPage`, toolbar z akcjami, batch update przez edge function (aby ominąć limit RLS per-row)

