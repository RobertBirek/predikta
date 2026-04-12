

# Plan: Auto-detekcja bazy i usunięcie "Aktualna baza" z wizarda

## Problem

Wizard pokazuje opcję "Aktualna baza danych", mimo że system powinien automatycznie wykryć działające połączenie i pominąć `/setup` całkowicie. Opcja ta jest zbędna.

## Rozwiązanie

1. Edge function `db-management` (akcja `status`) — oprócz sprawdzania `app_setup_config.is_initialized`, sprawdzi też czy kluczowe tabele istnieją i baza jest responsywna. Jeśli baza działa, ale nie ma rekordu `app_setup_config` — automatycznie go utworzy z `is_initialized: true` i zwróci `initialized: true`.

2. Usunięcie karty "Aktualna baza danych" z kroku 0 wizarda — zostaną tylko "Nowa instalacja" i "Przywróć z backupu".

3. Usunięcie `dbType === "current"` z logiki nawigacji (skip steps, canProceed itp.).

## Zmiany

### `supabase/functions/db-management/index.ts` — akcja `status`

Rozszerzyć logikę: jeśli `app_setup_config` nie istnieje lub `is_initialized === false`, wykonać test zasobów (np. zapytanie do `profiles`, `user_roles`). Jeśli tabele odpowiadają → auto-seed config z `is_initialized: true, db_type: 'current'` i zwrócić `initialized: true`.

```text
status action:
  1. Sprawdź app_setup_config → jeśli is_initialized=true → return initialized
  2. Jeśli brak rekordu lub false:
     a. Sprawdź czy tabela profiles istnieje (SELECT count(*) FROM profiles LIMIT 1)
     b. Jeśli OK → INSERT/UPDATE app_setup_config(is_initialized=true, db_type='current')
     c. Return initialized: true
  3. Jeśli błąd → return not_initialized
```

### `src/pages/SetupWizardPage.tsx`

- Usunąć kartę "Aktualna baza danych" z kroku 0
- Usunąć typ `"current"` z `DbType` — zostaje `"postgres" | "supabase" | null`
- Usunąć warunki `dbType === "current"` z `getNextStep`, `getPrevStep`, `canProceed`
- Krok 0: kliknięcie "Nowa instalacja" ustawia `installMode: "new"` i `dbType: null` (przechodzi do kroku 1 — wybór bazy)
- Krok 0: kliknięcie "Przywróć z backupu" jak dotychczas

### `src/pages/admin/settings/DatabaseSettingsPage.tsx`

Bez zmian — `db_type: "current"` nadal będzie obsługiwany w wyświetlaniu (auto-zainicjalizowane bazy dostaną ten typ).

## Pliki

| Plik | Zmiana |
|------|--------|
| `supabase/functions/db-management/index.ts` | Auto-detekcja w akcji `status` |
| `src/pages/SetupWizardPage.tsx` | Usunięcie karty "Aktualna baza", cleanup `current` z flow |

