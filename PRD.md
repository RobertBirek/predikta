## Nazwa produktu
Core Admin Panel

## Typ produktu
Platformowy rdzeń administracyjny dla przyszłych aplikacji SaaS.

## Cel produktu
[Informacja od użytkownika] Projekt ma być wstępem dla przyszłych aplikacji.

[Rekomendacja] Celem produktu jest skrócenie czasu startu kolejnych projektów przez dostarczenie gotowych modułów wspólnych:
- auth,
- onboarding,
- profile,
- role i permissions,
- audit,
- branding,
- settings,
- webhooki,
- administracja użytkownikami.

## Problem
Nowe aplikacje bardzo często odtwarzają te same elementy:
- logowanie,
- profile,
- uprawnienia,
- dashboard admina,
- konfigurację systemową,
- audit log,
- zarządzanie użytkownikami.

To wydłuża czas dowiezienia produktu, zwiększa koszty i prowadzi do niespójnej jakości.

## Główne grupy użytkowników

### Super Admin
Potrzebuje pełnej kontroli nad systemem i krytycznymi ustawieniami.

### Admin
Potrzebuje zarządzać użytkownikami, grupami, rolami i wybranymi obszarami systemu zgodnie z permissionami.

### User
Potrzebuje bezpiecznego dostępu do własnej strefy użytkownika.

## Zakres MVP

### Auth
- login,
- register,
- forgot password,
- reset password,
- Google OAuth,
- MFA/TOTP.

### User Area
- dashboard,
- profile,
- settings,
- notifications,
- logs,
- about,
- onboarding.

### Admin Area
- admin dashboard,
- users,
- user details,
- groups,
- roles i permissions,
- audit log,
- settings.

### System Settings
- company,
- branding,
- branding themes,
- SMTP,
- email templates,
- auth providers,
- registration settings,
- maintenance mode,
- webhooks.

## Poza MVP
- multi-tenant / workspaces,
- feature flags,
- impersonation,
- enterprise SSO,
- billing,
- zaawansowane raporty,
- rozbudowane observability.

## Nie robimy teraz
- pełnej izolacji tenantów,
- pełnego systemu billingowego,
- publicznego API dla klientów zewnętrznych,
- rozbudowanych workflow approval,
- zaawansowanego CMS-a.

## Główne reguły biznesowe
- onboarding jest wymagany po pierwszym logowaniu,
- user ma dostęp tylko do swoich danych,
- admin działa w granicach permissions,
- maintenance mode blokuje non-adminów,
- sekrety nie są jawnie odczytywalne po zapisaniu,
- zmiany users/roles/settings/webhooks/auth są audytowane,
- nie można utracić ostatniego super_admina,
- nie można wyłączyć wszystkich bezpiecznych ścieżek logowania.

## Statusy użytkownika
Model startowy:
- active,
- inactive,
- suspended,
- invited,
- deleted.

[Rekomendacja] Statusy powinny mieć jawne reguły przejść i skutków biznesowych.

## Kryteria akceptacji — Auth
- użytkownik może się zalogować,
- użytkownik może zarejestrować konto,
- użytkownik może zresetować hasło,
- onboarding uruchamia się po pierwszym logowaniu,
- suspended user nie otrzymuje dostępu do aplikacji.

## Kryteria akceptacji — Users
- admin widzi listę użytkowników zgodnie z permissionami,
- admin może tworzyć i edytować użytkowników przez bezpieczny backend,
- admin może zmieniać statusy użytkowników,
- user details pokazuje role, grupy i podstawową aktywność,
- bulk actions są walidowane.

## Kryteria akceptacji — Roles i Permissions
- role i permissiony mają osobny model,
- UI matrycy permissions działa,
- backend sprawdza permissiony niezależnie od UI,
- system blokuje krytyczne self-lockout.

## Kryteria akceptacji — Audit
- wszystkie krytyczne akcje zostawiają ślad w audit log,
- log zawiera co najmniej aktora, akcję, encję i czas,
- audit log nie jest edytowalny z UI.

## Kryteria akceptacji — Settings
- branding działa globalnie,
- settings mają walidację,
- sekrety są maskowane,
- maintenance mode działa natychmiast,
- auth providers nie pozwalają zostawić systemu bez sensownej ścieżki logowania.

## Kryteria akceptacji — Webhooks
- webhook można utworzyć i aktywować,
- można wykonać test dispatch,
- request jest podpisywany HMAC,
- logi prób są zapisywane.

## Miary sukcesu
- projekt nadaje się do użycia jako baza dla kolejnych aplikacji,
- podstawowe moduły administracyjne nie muszą być budowane od nowa,
- krytyczne akcje mają audit trail,
- dostęp jest kontrolowany przez role i permissions,
- settings są konfigurowalne bez zmian w kodzie.

## Ryzyka produktowe
- zbyt szeroki zakres MVP,
- zbyt techniczny UX dla adminów,
- nieczytelne skutki zmian settings,
- przeciążenie panelu funkcjami „na przyszłość”.

## Ryzyka techniczne
- luki między UI access a backend checks,
- wyciek sekretów,
- niespójny model permissions,
- brak strategii seedów i migracji,
- trudność rozbudowy do workspaces.

## Otwarte decyzje
- czy role pozostają enumem, czy przechodzą w przyszłości do pełnej tabeli,
- czy grupy będą mieć znaczenie dostępu,
- czy branding będzie kiedyś per workspace,
- czy settings history jest obowiązkowe w MVP czy tuż po MVP,
- czy panel admina ma mieć moduł `system_modules` już w pierwszej wersji.

## Kierunek architektoniczny
Budować produkt tak, aby nowe moduły mogły być dodawane przez:
- nowy feature folder,
- nowe permissiony,
- nowy wpis w nawigacji,
- nową tabelę domenową,
- nowe guards i reusable components,
bez przebudowy rdzenia.
