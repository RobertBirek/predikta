# Plan: Sekcja AI → Providers (UI-only)

## Zakres
Frontend-only. Dodajemy nową sekcję ustawień admina „AI → Providers”. Backend (tabele, RLS, edge functions, sync, FX, audyt) zostawiamy do późniejszego zadania dla Codex — w UI używamy typowanych mocków + jasnych TODO. Zero AI chat/assistant/promptów/routingu.

## Co dotyka, czego nie

Nie zmieniamy:
- globalnego layoutu, `AdminLayout`, `AdminSettingsLayout`, breadcrumbów (poza dodaniem nowych wpisów dla nowych route’ów),
- designu (tokens, kolory, typografia, spacing) — wyłącznie istniejące komponenty: `PageHeader`, `DataTable`, `SettingsSection`, `SettingsField`, `SettingsHistoryList`, `ConfirmDialog`, `PermissionGate`, `StatusBadge`, `EmptyState`, `LoadingState`, `ErrorState`, `Card*`, `Tabs`, `Switch`, `Input`, `Badge`, `TablePagination`, `SortableTableHead`.

Zmieniamy minimalnie:
- `src/features/routing/route-config.ts` — dodajemy wpis `'/admin/settings/ai/providers'` w `navGroup: 'Konfiguracja'` (ikona `Sparkles` / `Bot` z `lucide-react`), `breadcrumbs: ['Admin','Ustawienia','AI','Providers']`. Sidebar wczyta się automatycznie.
- `src/pages/admin/settings/AdminSettingsLayout.tsx` — dodanie pozycji w mapie `SETTINGS_SECTIONS` (`group: 'AI'`, `label: 'Providers'`). Bez zmian struktury layoutu.
- `src/App.tsx` — rejestracja nowych route’ów pod `/admin/settings`:
  - `ai/providers` → lista,
  - `ai/providers/new` → kreator,
  - `ai/providers/:providerId` → szczegóły (z zakładkami),
  - `ai/providers/:providerId/edit` → edycja.

## Nowe pliki

```
src/pages/admin/settings/ai/
  AiProvidersListPage.tsx
  AiProviderFormPage.tsx           // tryb create/edit, jeden komponent
  AiProviderDetailsPage.tsx        // Tabs: Status | Konfiguracja | Limity | Modele | Cennik | Synchronizacja | Historia
  components/
    ProviderStatusBadge.tsx        // mapowanie statusów na StatusBadge
    ProviderTypeBadge.tsx
    BudgetUsageBar.tsx             // progres + ostrzeżenie wg threshold
    ConnectionStatusCard.tsx
    ProviderModelsTable.tsx
    ProviderPricingTable.tsx
    ProviderSyncHistoryList.tsx
    ProviderFormSections/
      BasicsSection.tsx
      ConnectionSection.tsx        // pole sekretu z trybem „ustaw/rotuj”, helper o maskowaniu
      SyncSection.tsx
      BudgetSection.tsx
    confirm/
      providerCriticalDialogs.tsx  // wrappery na ConfirmDialog dla wszystkich akcji krytycznych

src/features/ai-providers/
  types.ts                         // AiProvider, AiProviderModel, AiProviderPricing, AiSyncJob, enums
  constants.ts                     // PROVIDER_TYPES, STATUSES, SYNC_SCHEDULES, BUDGET_THRESHOLDS, PRICING_SOURCES
  mockApi.ts                       // listProviders/getProvider/listModels/listPricing/listSyncJobs (in-memory, deterministic) — wyraźny TODO(Codex)
  validation.ts                    // zod schemas dla formularza
  queryKeys.ts
```

## Lista providerów (`AiProvidersListPage`)
- `PageHeader` z akcją „Dodaj providera” (`PermissionGate` na `settings.manage` jeśli istnieje, w przeciwnym razie `settings.read` + `is_admin` jak inne ekrany settings).
- `DataTable` z kolumnami: Nazwa, Typ, Status (`ProviderStatusBadge`), Endpoint, Liczba modeli, Waluta, Budżet, Wykorzystanie (`BudgetUsageBar`), Ostatni test, Ostatnia sync, Akcje.
- Search po nazwie/typie/endpoint, filtry: typ, status, „tylko z ostrzeżeniem limitu”. Sort + paginacja przez `TablePagination` + `SortableTableHead`.
- Stany: `LoadingState`, `EmptyState` („Nie dodano jeszcze żadnego providera AI”), `ErrorState`.
- Row actions: Szczegóły, Edytuj, Testuj połączenie, Synchronizuj teraz, Rotuj klucz, Włącz/Wyłącz, Usuń. Każda krytyczna akcja → `ConfirmDialog`.

## Formularz (`AiProviderFormPage`, create/edit)
Sekcje renderowane przez `SettingsSection`:
1. Dane podstawowe (Nazwa, Typ z `Select`, Status, Opis).
2. Połączenie (Base URL, API key z trybem „ustaw/rotuj” + helper „Sekret nie będzie widoczny po zapisie”, Organization/Project/Workspace ID, Region, Deployment name — pokazywane warunkowo dla Azure, OpenAI Compatible, itd., Nagłówki dodatkowe jako JSON `Textarea` w „Zaawansowane”).
3. Synchronizacja (switches modeli/cennika/limitów, `Select` harmonogramu, buttony „Testuj połączenie” i „Synchronizuj teraz” — w UI symulacja + toast).
4. Budżet (waluta, kwota w walucie, kwota w PLN read-only z kursu, próg ostrzeżenia jako `RadioGroup` 70/85/95%, tryb po przekroczeniu jako `RadioGroup` ostrzeżenie/blokada + info o przyszłych modułach AI).

Walidacja zod (URL, liczby ≥0, JSON-headers parsable). Dla Azure wymagany `deployment_name`. Helpery dla OpenAI Compatible i Local Runtime.

## Szczegóły (`AiProviderDetailsPage`)
- `PageHeader` z nazwą, `ProviderStatusBadge`, akcjami: Edytuj, Testuj, Sync, Rotuj klucz, Wyłącz, Usuń.
- `Tabs`:
  - **Status** — `ConnectionStatusCard` (ostatni test, wynik, czas odp., kod/komunikat błędu, daty ostatniego sukcesu/porażki).
  - **Konfiguracja** — read-only render konfiguracji (sekret jako maska).
  - **Limity i budżet** — `BudgetUsageBar`, kwoty, próg, tryb po przekroczeniu.
  - **Modele** — `ProviderModelsTable` (Model ID, Nazwa, Status lifecycle, Modalności jako badge’y, Context window, Max output, Tools/JSON/Vision, Ostatnia aktualizacja, Domyślny). Bez logiki użycia — wyłącznie konfiguracja.
  - **Cennik** — `ProviderPricingTable` z PLN/FX/źródłem + helper o pochodzeniu cen.
  - **Synchronizacja** — `ProviderSyncHistoryList` (typ joba, status, started/finished, error).
  - **Historia** — `SettingsHistoryList` z `setting_domain = 'ai_providers'` (gotowy do podpięcia gdy backend wstawi rekordy; do tego czasu `EmptyState`).

## Akcje krytyczne (wszystkie przez `ConfirmDialog`)
Usunięcie, wyłączenie, rotacja klucza, wymuszenie sync, zmiana hard limitu, zmiana base URL, czyszczenie modeli/cennika. Dialog pokazuje: czego dotyczy, odwracalność, skutek systemowy, wpływ na przyszłe moduły AI.

## Kontrakt dla Codex (sugestia, w TODO komentarzach + sekcja w PR)

Tabele:
- `ai_providers` (kolumny zgodne z polami Provider z briefu; `api_key` w `vault`, w tabeli tylko `secret_ref`),
- `ai_provider_models`,
- `ai_provider_pricing` (+ `fx_rates` lub kolumny inline),
- `ai_provider_sync_jobs`.

RLS: read — `is_admin`, manage — `has_role(super_admin)`. Audyt przez istniejący `audit_table_change` (dodać case `ai_providers` z `_sensitive_keys := ARRAY['secret_ref','config']`). Historia zmian przez istniejący `setting_history` z `setting_domain='ai_providers'`.

Edge functions (do napisania przez Codex): `ai-providers-test-connection`, `ai-providers-sync-models`, `ai-providers-sync-pricing`, `ai-providers-rotate-secret`. FX z dziennego kursu (cache w `app_settings`).

Dokumenty do aktualizacji przez Claude Code: `DB_SCHEMA.md` (4 nowe tabele), `API.md` (endpointy edge functions + RPC), `SECURITY.md` (sekret w vault, audyt sensitive keys, wymóg super_admin do rotacji), `TASKS.md` (Phase AI-Providers backend), `CHANGELOG.md` (frontend: dodano sekcję AI Providers — UI-only).

## Walidacja po implementacji
- Sidebar pokazuje nową pozycję w grupie „Konfiguracja”.
- `/admin/settings/ai/providers` renderuje listę z mockiem, empty state przy wyczyszczeniu.
- Formularz waliduje pola wg typu providera.
- Wszystkie akcje krytyczne wymagają `ConfirmDialog`.
- Brak zmian wizualnych w innych ekranach (regresja sidebara i innych settings).

## Out of scope
AI chat/assistant, prompty, routing zapytań do modeli, billing, multi-tenant, marketplace, realna integracja z providerami.
