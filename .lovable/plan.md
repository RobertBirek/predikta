

# Plan: Setup Wizard + zarządzanie bazą danych

## Zakres

Setup wizard przy pierwszym uruchomieniu z wyborem typu bazy danych i trybem instalacji. Strona zarządzania DB w panelu admina z backup/restore.

## Setup Wizard — flow

```text
Krok 1:  Powitanie — "Nowa instalacja" vs "Przywróć z backupu"
Krok 1a: Wybór bazy danych:
         - "PostgreSQL" — własny serwer Postgres (host/port/db/user/pass/SSL)
         - "Supabase" — zewnętrzny projekt Supabase (URL + service role key)
Krok 2:  Formularz połączenia + test (zależny od wyboru w 1a)
Krok 3:  (restore) Upload backupu + walidacja
         (nowa) Dane firmy + podgląd seeda
Krok 4:  Tworzenie konta super_admin (email + hasło)
Krok 5:  Wykonanie — progress bar + logi
Krok 6:  Przekierowanie do /login
```

### Krok 1a — karty wyboru

**Karta "PostgreSQL"**
- Ikona: Database
- Opis: "Połącz z własnym serwerem PostgreSQL. Pełna kontrola nad danymi."
- Formularz: host, port, database, username, password, SSL mode

**Karta "Supabase"**
- Ikona: Cloud
- Opis: "Połącz z zewnętrznym projektem Supabase. Wymaga URL i klucza service role."
- Formularz: Supabase URL, Service Role Key

## Edge Function `db-management`

Nowa edge function obsługująca akcje:
- `status` — sprawdza czy wymagane tabele istnieją
- `test-connection` — testuje połączenie (Postgres lub Supabase)
- `seed` — tworzy schemat + dane domyślne (role, permissions, branding, modules, etc.)
- `export-data` — eksportuje dane jako JSON (paginowany, do Storage bucket `backups`)
- `import-data` — importuje dane z backupu

## Strona `/admin/settings/database`

Nowa podstrona w sekcji System:
- **Połączenie** — aktualny typ bazy, status, formularz edycji
- **Backup** — eksport do JSON, lista backupów w Storage
- **Restore** — upload + walidacja + ConfirmDialog z ostrzeżeniem
- **Seed** — załaduj dane domyślne z ConfirmDialog

## Migracja bazy

Nowa tabela `app_setup_config`:

```sql
CREATE TABLE public.app_setup_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  db_type text NOT NULL DEFAULT 'postgres' CHECK (db_type IN ('postgres', 'supabase')),
  is_initialized boolean NOT NULL DEFAULT false,
  external_host text,
  external_port integer,
  external_db_name text,
  supabase_url text,
  initialized_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
```

RLS: odczyt dla authenticated, zapis tylko super_admin. Hasła/klucze przechowywane jako secrets (nie w tabeli).

Storage bucket `backups` — prywatny, dostęp super_admin.

## Pliki do utworzenia/zmodyfikowania

| Plik | Akcja |
|------|-------|
| `supabase/functions/db-management/index.ts` | Nowy |
| `src/pages/SetupWizardPage.tsx` | Nowy |
| `src/hooks/useSetupCheck.ts` | Nowy |
| `src/pages/admin/settings/DatabaseSettingsPage.tsx` | Nowy |
| `src/App.tsx` | Dodanie tras `/setup` i `/admin/settings/database` |
| `src/features/routing/route-config.ts` | Dodanie wpisu database |
| `src/pages/admin/settings/AdminSettingsLayout.tsx` | Dodanie sekcji "Baza danych" w grupie System |
| Migracja: tabela `app_setup_config` + bucket `backups` | Nowy |

## Detekcja pierwszego uruchomienia

Hook `useSetupCheck` w `App.tsx` — wywołuje `db-management` z akcją `status`. Jeśli `initialized === false`, przekierowuje na `/setup`. Wynik cache'owany w sessionStorage.

## Ograniczenia

- Edge functions timeout ~60s — duże bazy wymagają paginowanego eksportu
- Setup wizard zablokowany po inicjalizacji (nie można ponownie uruchomić bez resetu)
- Sekrety połączenia (hasło Postgres / service role key Supabase) przechowywane jako secrets, nie w tabeli

