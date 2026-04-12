

# Plan: Dodanie opcji "Aktualna baza (Lovable Cloud)" w Setup Wizard

## Problem

Setup wizard wymusza wybór zewnętrznej bazy danych, mimo że projekt już ma działającą bazę Lovable Cloud. Użytkownik powinien móc po prostu użyć aktualnej bazy bez konfigurowania czegokolwiek.

## Rozwiązanie

Dodać trzecią kartę wyboru w kroku 1a: **"Aktualna baza"** — domyślna, zalecana opcja, która pomija krok konfiguracji połączenia (bo połączenie już istnieje).

### Krok 1a — karty wyboru (po zmianach)

```text
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  ★ Aktualna     │  │   PostgreSQL    │  │   Supabase      │
│    baza         │  │   (zewnętrzny)  │  │   (zewnętrzny)  │
│                 │  │                 │  │                 │
│  Użyj bieżącej │  │  Własny serwer  │  │  Zewnętrzny     │
│  bazy danych.   │  │  PostgreSQL.    │  │  projekt.       │
│  Zalecane.      │  │                 │  │                 │
└─────────────────┘  └─────────────────┘  └─────────────────┘
```

## Zmiany w kodzie

### `src/pages/SetupWizardPage.tsx`

1. Rozszerzyć typ `DbType` o `"current"`: `type DbType = "current" | "postgres" | "supabase" | null`
2. Dodać trzecią kartę w kroku wyboru bazy — ikona `Server`, opis "Użyj bieżącej bazy danych. Zalecane.", badge "Zalecane"
3. Gdy `dbType === "current"` — pominąć krok konfiguracji połączenia i test connection (przejść od razu do kroku z danymi firmy / restore)
4. W `seed` payload wysyłać `db_type: "current"` zamiast "postgres"/"supabase"

### `supabase/functions/db-management/index.ts`

1. W `test-connection` — jeśli `db_type === "current"`, zwrócić sukces natychmiast (baza już połączona)
2. W `seed` — obsłużyć `db_type: "current"` tak samo jak obecne seedowanie (bo korzysta z wbudowanego klienta Supabase)

### Migracja

Zaktualizować CHECK constraint na kolumnie `db_type` w `app_setup_config`:
```sql
ALTER TABLE public.app_setup_config 
  DROP CONSTRAINT IF EXISTS app_setup_config_db_type_check;
ALTER TABLE public.app_setup_config 
  ADD CONSTRAINT app_setup_config_db_type_check 
  CHECK (db_type IN ('current', 'postgres', 'supabase'));
```

### `src/pages/admin/settings/DatabaseSettingsPage.tsx`

Dodać obsługę wyświetlania `db_type = "current"` jako "Aktualna baza (Lovable Cloud)" w sekcji status połączenia.

## Pliki do zmodyfikowania

| Plik | Zmiana |
|------|--------|
| `src/pages/SetupWizardPage.tsx` | Nowy typ, trzecia karta, skip connection step |
| `supabase/functions/db-management/index.ts` | Obsługa `db_type: "current"` |
| `src/pages/admin/settings/DatabaseSettingsPage.tsx` | Wyświetlanie "Aktualna baza" |
| Migracja SQL | Aktualizacja CHECK constraint |

