# PLAN.md

## Cel planu
Dostarczyć stabilne MVP Core Admin Panel jako platformowy starter dla przyszłych aplikacji SaaS.

## Status planu
- [Informacja od użytkownika] Zakres bazowy obejmuje auth, strefę użytkownika, panel admina, RBAC, audit, settings, branding i webhooki.
- [Rekomendacja] Prace prowadzić etapowo, z jasnymi zależnościami i kryteriami domknięcia.
- [Założenie robocze] Najpierw budujemy fundamenty domeny i dostępu, dopiero potem rozbudowane moduły settings.

## Dobór skills dla Codex w planie
Skills potrzebne od startu:
- React + TypeScript
- React Router + guards
- Tailwind + shadcn/ui
- TanStack Query
- react-hook-form + zod
- Supabase Auth / DB / RLS / Storage
- Edge Functions / RPC
- modeling danych i RBAC
- bezpieczeństwo aplikacji

Skills potrzebne w późniejszych etapach:
- webhook design
- SMTP integration
- seed strategy
- hardening
- observability

## Etap 0 — Doprecyzowanie domeny i modelu
Typ: krytyczne dla MVP

### Wejścia
- opis produktu,
- lista tras,
- lista tabel,
- założenia dot. auth i settings.

### Zakres
- model encji,
- enumy,
- statusy użytkownika,
- role i permissions,
- główne reguły biznesowe,
- decyzje o settings globalnych vs specjalizowanych.

### Wyjścia
- gotowy DB schema draft,
- lista seed data,
- lista krytycznych permissionów,
- lista edge case’ów.

### Ryzyka
- niespójne role i permissions,
- zbyt ogólne settings,
- niejawne reguły statusów.

### Kryteria zakończenia
- każda encja ma cel,
- statusy są zdefiniowane,
- krytyczne reguły bezpieczeństwa są jawne.

## Etap 1 — App Shell i Auth
Typ: krytyczne dla MVP

### Zależności
- wymaga zakończenia etapu 0.

### Zakres
- struktura projektu,
- layout publiczny, UserLayout, AdminLayout,
- routing,
- login, register, forgot/reset password,
- onboarding redirect,
- basic theme providers.

### Wyjścia
- użytkownik może wejść do właściwej strefy,
- działa ochrona tras,
- działa redirect po pierwszym logowaniu.

### Ryzyka
- błędne guards,
- niepełne przejścia auth,
- niespójny routing.

### Kryteria zakończenia
- działa login,
- działa rejestracja,
- działa reset hasła,
- działa onboarding gate,
- działa admin gate.

## Etap 2 — Model dostępu i RBAC
Typ: krytyczne dla MVP

### Zależności
- wymaga etapu 1.

### Zakres
- user_roles,
- permissions,
- role_permissions,
- permission helpers,
- UI guards,
- backend checks,
- zabezpieczenia krytycznych zmian.

### Wyjścia
- system poprawnie wyznacza effective permissions,
- dostęp do widoków i akcji jest kontrolowany.

### Ryzyka
- zbyt słabe backend validation,
- luki między UI a backendem,
- niebezpieczne self-lockout.

### Kryteria zakończenia
- role i permissions działają spójnie,
- admin nie widzi modułów bez dostępu,
- krytyczne operacje nie przechodzą bez permissionu.

## Etap 3 — User Self-Service
Typ: krytyczne dla MVP

### Zależności
- wymaga etapów 1 i 2.

### Zakres
- profile,
- settings użytkownika,
- notifications,
- logs,
- about,
- avatar upload.

### Wyjścia
- użytkownik zarządza własnymi danymi,
- działa odczyt własnych powiadomień i logów.

### Ryzyka
- zbyt szeroki self-edit,
- przecieki danych,
- niespójne preferencje motywu.

### Kryteria zakończenia
- user czyta i edytuje tylko swoje dane,
- upload avataru działa,
- notifications i logs są dostępne.

## Etap 4 — Admin Users i Groups
Typ: krytyczne dla MVP

### Zależności
- wymaga etapów 1, 2 i 3.

### Zakres
- users list,
- user details,
- create/edit/update status,
- soft delete,
- groups,
- przypisywanie ról,
- przypisywanie grup,
- bulk actions,
- CSV export.

### Wyjścia
- admin może operacyjnie zarządzać użytkownikami i grupami.

### Ryzyka
- błędne bulk actions,
- brak walidacji status transitions,
- słaba ochrona krytycznych zmian.

### Kryteria zakończenia
- CRUD users działa przez backend,
- grupy działają poprawnie,
- statusy są walidowane,
- akcje są audytowane.

## Etap 5 — Audit i Notifications Infrastructure
Typ: krytyczne dla MVP

### Zależności
- równoległe do etapu 4, ale helpery powinny powstać wcześniej.

### Zakres
- audit_logs,
- logAuditEvent(),
- createNotification(),
- ekran audit log.

### Wyjścia
- ścieżka audytu dla krytycznych działań,
- podstawowa komunikacja in-app.

### Ryzyka
- zbyt mało danych w logu,
- niespójne action codes,
- brak standardów severity.

### Kryteria zakończenia
- każda krytyczna akcja ma audit log,
- audit log da się filtrować,
- user notifications działają.

## Etap 6 — System Settings i Branding
Typ: krytyczne dla MVP

### Zależności
- wymaga stabilnego RBAC i audit.

### Zakres
- company settings,
- branding settings,
- branding themes,
- auth providers,
- registration settings,
- SMTP,
- email templates,
- maintenance mode.

### Wyjścia
- system jest konfigurowalny bez zmian w kodzie.

### Ryzyka
- wyciek sekretów,
- zablokowanie logowania,
- niebezpieczny custom CSS,
- brak historii zmian.

### Kryteria zakończenia
- settings mają walidację,
- settings są audytowane,
- sekrety są maskowane,
- maintenance mode działa poprawnie.

## Etap 7 — Webhooks
Typ: ważne dla MVP

### Zależności
- wymaga audit, backend helpers i katalogu eventów.

### Zakres
- webhook_events,
- webhooks,
- webhook_logs,
- dispatch-webhook,
- HMAC,
- retry/timeout,
- test dispatch.

### Wyjścia
- system może wysyłać zdarzenia na zewnątrz.

### Ryzyka
- zbyt słabe logowanie błędów,
- przeciek sekretu,
- brak retry policy.

### Kryteria zakończenia
- webhooki są konfigurowalne,
- dispatch jest logowany,
- test dispatch działa.

## Etap 8 — Reusable Infrastructure i UX Polish
Typ: krytyczne dla skalowania projektu

### Zależności
- najlepiej prowadzić równolegle od początku, ale domknąć po pierwszych modułach.

### Zakres
- DataTable,
- PageHeader,
- ConfirmDialog,
- StatusBadge,
- PermissionGate,
- EmptyState / LoadingState / ErrorState,
- breadcrumbs,
- command menu.

### Wyjścia
- spójny wzorzec dla kolejnych modułów.

### Ryzyka
- duplikacja komponentów,
- niespójne widoki admina,
- trudna skalowalność.

### Kryteria zakończenia
- nowe widoki korzystają ze wspólnych wzorców,
- UX jest przewidywalny,
- infrastruktura nadaje się do ponownego użycia.

## Etap 9 — Hardening i testy końcowe
Typ: obowiązkowe przed użyciem jako starter produkcyjny

### Zależności
- wymaga wszystkich kluczowych etapów.

### Zakres
- setting_history,
- testy RLS,
- testy permissions,
- testy self-lockout prevention,
- testy auth provider safety,
- testy bulk actions,
- smoke tests,
- regresja.

### Wyjścia
- projekt jest bezpieczniejszy i gotowy do reuse.

### Ryzyka
- niejawne edge case’y,
- regresje po zmianach settings,
- niewidoczne błędy dostępu.

### Kryteria zakończenia
- istnieje checklista regresji,
- edge case’y mają pokrycie testowe,
- projekt spełnia minimalne zasady SECURITY.md.

## Etap 10 — Przygotowanie pod przyszłość
Typ: po MVP

### Zakres
- system_modules,
- placeholder pod workspaces,
- placeholder pod feature flags,
- rozszerzenie dashboardów,
- eksport audit/webhook logs.

### Kryteria zakończenia
- rdzeń nie wymaga przebudowy do dalszej rozbudowy.

## Zasada planowania
Jeśli pojawia się konflikt między szybkością a stabilnością rdzenia, priorytet ma stabilność rdzenia.
