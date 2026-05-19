# AGENTS.md

## Cel dokumentu
Ten dokument definiuje role, granice odpowiedzialności i zasady współpracy między Lovable i Codex przy rozwoju projektu Core Admin Panel.

## Charakter projektu
Core Admin Panel jest platformowym rdzeniem administracyjnym dla przyszłych aplikacji SaaS. Nie jest jednorazowym panelem demo. Ma być rozwijany jak produkt bazowy.

## Jedno źródło prawdy

### Źródło prawdy dla produktu i UI
- Lovable Project Knowledge
- PRD.md
- UX_UI_GUIDELINES.md

Ten obszar obejmuje:
- cel produktu,
- zakres MVP,
- ekrany i widoki,
- layout,
- routing,
- nawigację,
- design system,
- główne flow użytkownika,
- reguły UX.

### Źródło prawdy dla implementacji technicznej
- AGENTS.md
- DB_SCHEMA.md
- API.md
- SECURITY.md
- PLAN.md
- TASKS.md

## Podział odpowiedzialności

### Lovable odpowiada za
- strukturę produktu,
- architekturę ekranów,
- layout,
- routing,
- nawigację,
- design system,
- styl UI,
- główne flow użytkownika,
- nowe ekrany,
- nowe komponenty wizualne,
- zmiany produktowo-UXowe.

### Codex odpowiada za
- logikę biznesową,
- walidacje,
- integracje,
- Supabase Auth / DB / RLS / Storage / Edge Functions,
- testy,
- bugfixy,
- bezpieczeństwo,
- performance,
- minimalne techniczne refactory związane z taskiem.

## Twarde zakazy dla Codex bez wyraźnej zgody
Codex nie może samodzielnie:
- zmieniać wyglądu aplikacji,
- zmieniać layoutu,
- zmieniać routingu,
- zmieniać nawigacji,
- zmieniać nazw widoków,
- zmieniać design systemu,
- zmieniać spacingu, typografii i kolorystyki,
- przebudowywać istniejącego flow użytkownika,
- robić szerokiego refactoru niezwiązanego z zadaniem,
- naruszać komponentów i ekranów chronionych przez Lovable.

## Obszary chronione
Domyślnie chronione są:
- sidebar,
- breadcrumbs,
- layouty,
- routing,
- nazwy ekranów,
- struktura settings,
- układ dashboardów,
- sposób prezentacji ekranów user/admin.

## Zasada minimalnego diffu dla Codex
Każda zmiana od Codex:
- ma być lokalna,
- ma być zadaniowa,
- ma mieć minimalny diff,
- ma wskazywać zmienione pliki,
- ma uzasadniać każdą zmianę,
- ma uwzględniać regresję UI i zachowania.

## Definition of Done dla zmiany od Codex
Zmiana jest gotowa, gdy:
- realizuje dokładnie zakres zadania,
- nie przebudowuje UI bez zgody,
- nie narusza flow,
- ma backend validation, jeśli dotyczy logiki krytycznej,
- ma permission check, jeśli dotyczy dostępu,
- ma audit log, jeśli dotyczy krytycznej akcji,
- ma sprawdzone edge case’y,
- ma sprawdzoną regresję.

## Definition of Done dla zmiany od Lovable
Zmiana jest gotowa, gdy:
- poprawia lub rozwija strukturę produktu,
- jest spójna z istniejącym UI,
- nie zmienia niejawnie flow krytycznych obszarów,
- nie wprowadza chaosu w design systemie,
- jest gotowa do bezpiecznej implementacji przez Codex.

## Krytyczne reguły
- nie wolno utracić ostatniego super_admina,
- nie wolno wyłączyć wszystkich bezpiecznych metod logowania,
- maintenance mode nie może zablokować admina,
- sekrety nie mogą wracać do klienta,
- audit log nie może być traktowany jako zwykła tabela edytowalna.

## Zasady przeglądu zmian
Każda większa zmiana powinna odpowiadać na pytania:
1. Czy to jest obszar Lovable czy Codex?
2. Czy zmiana nie narusza chronionego UI?
3. Czy logika krytyczna jest sprawdzana po backendzie?
4. Czy zasady permissions są zachowane?
5. Czy działanie jest audytowane?
6. Czy zmiana jest minimalna i uzasadniona?

## Claude Code odpowiada za

Claude Code to narzędzie do kontrolowanego audytu i zadań repozytoryjnych.

### Zakres odpowiedzialności
- analiza repozytorium i audyt codebase,
- typecheck (`npm run typecheck`),
- lint (`npm run lint`),
- build (`npm run build`),
- testy (`npm run test`),
- przegląd spójności kodu z dokumentacją,
- rekomendacje zmian i raporty audytowe,
- aktualizacje plików dokumentacji (.md),
- PR summary,
- kontrolowany refactor tylko po osobnym zatwierdzeniu.

### Twarde zasady dla Claude Code
- nie implementuje nowych funkcji bez zatwierdzenia,
- nie zmienia UI, layoutu, routingu, design systemu,
- nie zmienia modelu danych ani API bez zatwierdzenia,
- nie zmienia security flow,
- każda zmiana pliku kodu musi być minimalna i uzasadniona taskiem.

### Typowe zadania Claude Code
- naprawianie błędów lint/typecheck,
- tworzenie `.env.example`,
- aktualizacja TASKS.md, CHANGELOG.md, PLAN.md, DB_SCHEMA.md, DEPLOYMENT.md,
- generowanie promptów dla Lovable i Codex na podstawie raportu audytowego,
- weryfikacja czy Phase N jest zakończona przed kolejną fazą.

---

## Self-hosted Supabase — źródło prawdy

Faktyczny backend Core Admin Panel to self-hosted Supabase w Docker Compose na VPS.

### Zasady dla Lovable
- Lovable nie może zakładać, że backendem jest projekt Supabase utworzony przez Lovable (Lovable Supabase / Supabase Cloud).
- Lovable nie może tworzyć nowych tabel ani migracji DB bez osobnego zadania technicznego zatwierdzonego przez Codex/Claude Code.
- Lovable nie może zmieniać zmiennych środowiskowych ani konfiguracji Supabase.
- Jeśli Lovable potrzebuje danych lub hooków, które nie istnieją w API.md, ma zostawić czytelne TODO dla Codex, a nie tworzyć alternatywny backend w Lovable.

### Zasady dla Claude Code
- Claude Code może aktualizować pliki wiedzy (.md) i sprawdzać spójność dokumentacji z faktycznym wdrożeniem self-hosted.
- Claude Code może weryfikować spójność kodu z kontraktami z API.md, DB_SCHEMA.md i SECURITY.md.

### Zasady dla Codex
- Codex odpowiada za integrację z realnym self-hosted Supabase: migracje, RLS, Edge Functions, runtime config, backup/restore/migration engine.
- Codex nie zmienia konfiguracji Supabase Cloud ani nie tworzy zależności od Lovable Supabase.

---

## Runtime Bootstrap, Backupy i Migracje DB

### Lovable odpowiada za
- setup wizard UX,
- ekrany konfiguracji bazy danych,
- ekran listy backupów,
- ekran restore flow,
- ekran migracji,
- potwierdzenia, ostrzeżenia i czytelność flow krytycznych.

### Codex odpowiada za
- runtime bootstrap API,
- zapis aktywnej konfiguracji runtime poza DB,
- backup manager,
- restore manager,
- migration manager,
- integrację z dump/restore,
- zgodność wersji backup ↔ aplikacja,
- bezpieczeństwo sekretów,
- testy edge case’ów.

### Twarde zakazy dla Codex
Codex nie może bez zgody:
- przebudować setup wizarda zaprojektowanego przez Lovable,
- zmieniać kolejności kroków UX,
- zmieniać layoutu settings,
- zmieniać struktury ekranów i nawigacji.

### Dodatkowe Definition of Done dla operacji DB
Zmiana jest gotowa, gdy:
- backend waliduje połączenie i zgodność wersji,
- sekrety nie wracają do klienta,
- backup zawiera manifest wersji,
- restore ma preflight i audit log,
- migracja ma preflight, cutover i post-check,
- UI nie zostało przebudowane poza uzgodnionym zakresem.
