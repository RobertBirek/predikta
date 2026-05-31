# AGENTS.md

## Cel dokumentu
Ten dokument definiuje role, granice odpowiedzialności i zasady współpracy przy rozwoju projektu Core Admin Panel. Projekt jest w pełni self-hosted (VPS + Docker Compose + Supabase) i nie korzysta z Lovable Cloud ani Supabase Cloud.

## Charakter projektu
Core Admin Panel jest platformowym rdzeniem administracyjnym dla przyszłych aplikacji SaaS. Nie jest jednorazowym panelem demo. Ma być rozwijany jak produkt bazowy.

## Jedno źródło prawdy

### Źródło prawdy dla produktu i UI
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

### Claude Code odpowiada za (UI/produktowe)
- strukturę produktu i architekturę ekranów (wyłącznie po zatwierdzeniu),
- nowe ekrany i komponenty wizualne (wyłącznie po zatwierdzeniu),
- zmiany produktowo-UXowe (wyłącznie po zatwierdzeniu).

### Claude Code odpowiada za
- logikę biznesową,
- walidacje,
- integracje,
- Supabase Auth / DB / RLS / Storage / Edge Functions,
- testy,
- bugfixy,
- bezpieczeństwo,
- performance,
- minimalne techniczne refactory związane z taskiem.

## Twarde zakazy dla Claude Code bez wyraźnej zgody
Claude Code nie może samodzielnie:
- zmieniać wyglądu aplikacji,
- zmieniać layoutu,
- zmieniać routingu,
- zmieniać nawigacji,
- zmieniać nazw widoków,
- zmieniać design systemu,
- zmieniać spacingu, typografii i kolorystyki,
- przebudowywać istniejącego flow użytkownika,
- robić szerokiego refactoru niezwiązanego z zadaniem.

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

## Krytyczne reguły
- nie wolno utracić ostatniego super_admina,
- nie wolno wyłączyć wszystkich bezpiecznych metod logowania,
- maintenance mode nie może zablokować admina,
- sekrety nie mogą wracać do klienta,
- audit log nie może być traktowany jako zwykła tabela edytowalna.

## Zasady przeglądu zmian
Każda większa zmiana powinna odpowiadać na pytania:
1. Czy zmiana nie narusza chronionego UI?
2. Czy logika krytyczna jest sprawdzana po backendzie?
3. Czy zasady permissions są zachowane?
4. Czy działanie jest audytowane?
5. Czy zmiana jest minimalna i uzasadniona?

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
- audyt bezpieczeństwa codebase i wdrożenie poprawek,
- weryfikacja czy Phase N jest zakończona przed kolejną fazą.

---

## Self-hosted Supabase — źródło prawdy

Faktyczny backend Core Admin Panel to self-hosted Supabase w Docker Compose na VPS (stos `app/deploy/compose.yaml`). Nie ma zależności od Lovable Cloud ani Supabase Cloud.

### Zasady dla Claude Code
- Może aktualizować pliki wiedzy (.md) i sprawdzać spójność dokumentacji z faktycznym wdrożeniem self-hosted.
- Może weryfikować spójność kodu z kontraktami z API.md, DB_SCHEMA.md i SECURITY.md.
- Odpowiada za integrację z realnym self-hosted Supabase: migracje, RLS, Edge Functions, runtime config, backup/restore/migration engine.
- Nie tworzy zależności od Supabase Cloud.

---

## Runtime Bootstrap, Backupy i Migracje DB

### Claude Code odpowiada za
- runtime bootstrap API,
- zapis aktywnej konfiguracji runtime poza DB,
- backup manager,
- restore manager,
- migration manager,
- integrację z dump/restore,
- zgodność wersji backup ↔ aplikacja,
- bezpieczeństwo sekretów,
- testy edge case’ów,
- UX flow krytycznych operacji (setup wizard, restore, migracje) — wyłącznie po zatwierdzeniu.

### Dodatkowe Definition of Done dla operacji DB
Zmiana jest gotowa, gdy:
- backend waliduje połączenie i zgodność wersji,
- sekrety nie wracają do klienta,
- backup zawiera manifest wersji,
- restore ma preflight i audit log,
- migracja ma preflight, cutover i post-check,
- UI nie zostało przebudowane poza uzgodnionym zakresem.
