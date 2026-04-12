Projekt: Core Admin Panel

To jest uniwersalny, polskojęzyczny rdzeń administracyjny dla przyszłych aplikacji SaaS.

NAJWAŻNIEJSZA ZASADA
Zachowuj obecny wygląd, układ, routing, nawigację i UX aplikacji, jeśli już istnieją. Nie przebudowuj layoutu ani flow bez wyraźnej prośby biznesowej. Zmiany wprowadzaj lokalnie i komponentowo. Priorytet: spójność istniejącego projektu ponad kreatywne przebudowy.

PODZIAŁ RÓL
Lovable odpowiada za:
- produkt,
- ekrany,
- layout,
- routing,
- nawigację,
- design system,
- UI,
- główne flow użytkownika.

Codex odpowiada za:
- logikę biznesową,
- walidacje,
- integracje,
- Supabase Auth / DB / RLS / Storage / Edge Functions,
- testy,
- bugfixy,
- bezpieczeństwo,
- minimalny refactor techniczny.

Codex nie może bez zgody:
- zmieniać wyglądu,
- zmieniać layoutu,
- zmieniać routingu,
- zmieniać nawigacji,
- zmieniać nazw ekranów,
- zmieniać design systemu,
- przebudowywać flow użytkownika.

CEL PRODUKTU
Dostarczyć gotowy fundament dla kolejnych aplikacji z modułami:
- auth,
- onboarding,
- profile,
- settings usera,
- notifications,
- logs,
- users,
- groups,
- roles i permissions,
- audit log,
- branding,
- SMTP,
- email templates,
- auth providers,
- registration settings,
- maintenance mode,
- webhooki.

GRUPY UŻYTKOWNIKÓW
- super_admin
- admin
- user

ZAKRES MVP
- login / register / forgot / reset
- Google OAuth
- MFA/TOTP
- onboarding
- user area
- admin area
- users
- groups
- roles i permissions
- audit
- settings
- branding
- webhooki

GŁÓWNE FLOW
- gość loguje się lub rejestruje
- nowy użytkownik przechodzi onboarding
- user trafia do dashboardu
- admin trafia do panelu admina
- admin zarządza użytkownikami, grupami, rolami i settings

ZASADY UI
- cały interfejs po polsku
- sidebar + breadcrumbs + command menu
- spójny admin SaaS
- reusable page structure
- brak hardcoded kolorów
- branding przez CSS variables
- light/dark/system

ZASADY NAWIGACJI
- wyraźny podział user area i admin area
- moduły bez dostępu ukryte
- każda strona z czytelnym tytułem i opisem
- nie buduj dead-end navigation

ARCHITEKTURA PRODUKTU
- modularna
- gotowa do rozbudowy
- MVP single-tenant, ale bez blokady pod future workspaces

OCHRONA PROJEKTU
Jeśli projekt już istnieje:
- wygląd jest chroniony
- układ jest chroniony
- flow jest chronione
- routing jest chroniony
- design system jest chroniony

Domyślna zasada:
nie przebudowuj, tylko doprecyzowuj i rozwijaj lokalnie.
