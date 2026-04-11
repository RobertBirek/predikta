# AGENTS.md

## Cel dokumentu
Ten dokument definiuje role, odpowiedzialności, zasady decyzyjne i Definition of Done dla projektu Core Admin Panel.

## Kontekst projektu
[Informacja od użytkownika] Core Admin Panel jest uniwersalnym, polskojęzycznym rdzeniem administracyjnym dla przyszłych aplikacji SaaS.

[Rekomendacja] Projekt należy traktować jako platformowy starter, a nie jako jednorazowy panel. Każda decyzja powinna wspierać:
- ponowne użycie modułów,
- bezpieczeństwo,
- spójność UX,
- łatwą rozbudowę o nowe funkcje i moduły.

[Założenie robocze] MVP jest single-tenant, ale architektura nie może utrudniać późniejszego dodania workspaces / multi-tenant.

## Role projektowe i odpowiedzialności

### 1. Product Owner
Odpowiada za:
- zakres MVP,
- priorytety biznesowe,
- decyzje dotyczące roadmapy,
- akceptację funkcjonalną.

### 2. Solution Architect
Odpowiada za:
- architekturę domeny i modułów,
- granice odpowiedzialności frontend/backend,
- wzorce bezpieczeństwa,
- gotowość projektu do rozbudowy.

### 3. Frontend Engineer
Odpowiada za:
- layouty,
- routing,
- komponenty współdzielone,
- formularze,
- tabele,
- stany loading/empty/error,
- zgodność UI z UX_UI_GUIDELINES.md.

### 4. Backend Engineer
Odpowiada za:
- model danych,
- migracje,
- RLS,
- RPC,
- Edge Functions,
- bezpieczne operacje uprzywilejowane,
- logikę settings i webhooków.

### 5. UX Strateg / Product Designer
Odpowiada za:
- strukturę ekranów,
- czytelność nawigacji,
- wzorce formularzy i tabel,
- jakość mikrocopy,
- spójność branding/theming.

### 6. QA / Reviewer
Odpowiada za:
- testy przepływów krytycznych,
- testy uprawnień,
- testy edge case’ów,
- regresję po zmianach settings, auth i ról.

## Zasady decyzyjne

### Decyzje wymagające akceptacji architektonicznej
Poniższe zmiany nie powinny być wdrażane bez świadomej decyzji architektonicznej:
- zmiana modelu ról lub permissionów,
- zmiana modelu statusów użytkownika,
- zmiana struktury settings lub sposobu przechowywania sekretów,
- dodanie nowej Edge Function,
- dodanie nowej tabeli domenowej,
- zmiana wzorców reusable infrastructure,
- zmiana strategii themingu,
- zmiana zasad RLS.

### Decyzje wymagające akceptacji produktowej
- rozszerzenie lub zawężenie MVP,
- dodanie nowego modułu do sidebara,
- zmiana zakresu widoczności danych dla adminów,
- dodanie integracji zewnętrznej,
- dodanie funkcji poza podstawowy core admin.

## Definition of Done dla modułu
Moduł uznaje się za gotowy, gdy spełnia wszystkie warunki:
- ma zdefiniowany cel biznesowy,
- ma określone role i permissiony,
- ma poprawny route guard,
- ma stany loading, empty i error,
- ma polskie etykiety i komunikaty,
- wykorzystuje reusable components tam, gdzie to uzasadnione,
- operacje krytyczne nie są wykonywane wyłącznie po stronie klienta,
- krytyczne akcje są logowane w audit log,
- edge case’y zostały jawnie przeanalizowane,
- został sprawdzony pod kątem zgodności z SECURITY.md i UX_UI_GUIDELINES.md.

## Zasady implementacyjne
- Architektura: feature-based.
- Formularze: react-hook-form + zod.
- Pobieranie danych: TanStack Query.
- Komponenty UI: shadcn/ui + Tailwind + semantic tokens.
- Routing: React Router + guards + metadata tras.
- Tabele administracyjne: wspólny wzorzec DataTable.
- Statusy: wspólny StatusBadge.
- Potwierdzenia: wspólny ConfirmDialog.
- Widoczność UI: PermissionGate.
- Toasty: sonner.
- Wszystkie teksty interfejsu po polsku.

## Zasady bezpieczeństwa
- Sekrety nie mogą wracać do klienta w jawnej postaci.
- RLS jest domyślnie aktywne.
- Operacje uprzywilejowane przechodzą przez backend.
- Nie wolno dopuścić do utraty ostatniego super_admina.
- Nie wolno dopuścić do wyłączenia wszystkich bezpiecznych metod logowania.
- Zmiany auth, SMTP, webhooków, permissions i maintenance mode muszą być audytowane.

## Zasady przeglądu zmian
Każdy większy PR lub iteracja powinna odpowiadać na pytania:
1. Czy zachowano zgodność z modelem uprawnień?
2. Czy nowa logika nie przenosi krytycznych decyzji tylko do klienta?
3. Czy akcje są odpowiednio logowane?
4. Czy dane wrażliwe są zabezpieczone?
5. Czy UX jest spójny z resztą panelu?
6. Czy nowy moduł korzysta z reusable infrastructure?
7. Czy dodano obsługę edge case’ów?

## Zasada nadrzędna
Core Admin Panel ma być rozwijany jak produkt platformowy. Każde obejście „tylko na teraz” musi być jawnie oznaczone jako dług techniczny.
