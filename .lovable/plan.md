

# Plan: Moduł „Baza danych" — Database Center + Setup Wizard + Migration

## Zakres

1. **Setup Wizard** — przebudowa `/setup` na 7-krokowy flow
2. **Database Center** — przebudowa `/admin/settings/database` na zakładkowy moduł (Overview, Backups, Restore, Migracja)

Bez zmian w backendzie, sidebarze, layoutach, istniejącym routingu.

---

## A. Setup Wizard (`/setup`)

Przebudowa `SetupWizardPage.tsx` na 7 kroków z wizualnym stepperem:

| Krok | Nazwa | Opis |
|------|-------|------|
| 0 | Tryb | Nowa baza / Przywróć z backupu / Podłącz istniejącą |
| 1 | Typ bazy | **Supabase Cloud** / **Supabase Self-hosted** |
| 2 | Połączenie | Formularz konfiguracji (URL + Service Role Key) + przycisk „Testuj" |
| 3 | Test | Wynik testu (sukces/błąd), retry |
| 4 | Źródło danych | Dane domyślne / Backup domyślny / Backup z listy / Upload pliku |
| 5 | Podsumowanie | Konto admin + preview co zostanie wykonane |
| 6 | Inicjalizacja | Progress bar, logi, zakończenie → redirect do `/login` |

Krok 1 oferuje dwie karty:
- **Supabase Cloud** — połączenie z zarządzanym projektem Supabase (hosted)
- **Supabase Self-hosted** — połączenie z własną instancją Supabase (self-hosted)

Oba warianty używają tego samego formularza (URL + Service Role Key) w kroku 2, ale z innym placeholderem i opisem.

Nowy komponent: `src/components/SetupStepper.tsx` — reusable stepper z nazwami kroków.

---

## B. Database Center (`/admin/settings/database`)

Zamiana `DatabaseSettingsPage.tsx` na stronę z `Tabs` (4 zakładki):

### B1. Przegląd (Overview)
- Typ bazy + ikona, status połączenia (badge)
- Ostatni backup / restore (daty lub „—")
- Quick actions: „Utwórz backup", „Testuj połączenie"
- Karta seed: „Załaduj dane domyślne" z ConfirmDialog

### B2. Kopie zapasowe (Backups)
- Toolbar: przycisk „Utwórz backup"
- Tabela: Nazwa, Data, Rozmiar, Domyślny (badge), Akcje (Pobierz, Przywróć, Usuń, Ustaw domyślny)
- Drawer szczegółów (Sheet) po kliknięciu wiersza
- EmptyState, LoadingState, ConfirmDialog dla akcji destrukcyjnych

### B3. Przywracanie (Restore)
- Wybór źródła: backup z listy LUB upload JSON
- Ostrzeżenie (destructive border): „Ta operacja nadpisze dane"
- ConfirmDialog z opisem skutków
- Status przywracania (progress + logi)

### B4. Migracja
Wieloetapowy stepper (reuse `SetupStepper`):

| Krok | Opis |
|------|------|
| 1 | Wybór docelowego typu: **Supabase Cloud** / **Supabase Self-hosted** |
| 2 | Formularz połączenia docelowego (URL + Service Role Key) |
| 3 | Test połączenia docelowego |
| 4 | Preview: checklista tabel do przeniesienia |
| 5 | Potwierdzenie (ConfirmDialog z ostrzeżeniem) |
| 6 | Status migracji (placeholder: queued/running/succeeded/failed) |

---

## Pliki do utworzenia/zmodyfikowania

| Plik | Akcja |
|------|-------|
| `src/components/SetupStepper.tsx` | **Nowy** — reusable stepper |
| `src/pages/SetupWizardPage.tsx` | **Przebudowa** — 7 kroków, tylko Supabase Cloud/Self-hosted |
| `src/pages/admin/settings/DatabaseSettingsPage.tsx` | **Przebudowa** — Tabs wrapper |
| `src/pages/admin/settings/database/DatabaseOverviewTab.tsx` | **Nowy** |
| `src/pages/admin/settings/database/DatabaseBackupsTab.tsx` | **Nowy** |
| `src/pages/admin/settings/database/DatabaseRestoreTab.tsx` | **Nowy** |
| `src/pages/admin/settings/database/DatabaseMigrationTab.tsx` | **Nowy** |
| `src/pages/admin/settings/database/BackupDetailsSheet.tsx` | **Nowy** |

Bez zmian: `App.tsx`, `AdminSidebar.tsx`, `route-config.ts`, `AdminSettingsLayout.tsx`.

