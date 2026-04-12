

# Plan: Uniwersalny backup i restore

## Problem

Obecny eksport/import ma zahardkodowaną listę tabel. Gdy aplikacja się rozwija i pojawiają się nowe tabele, backup ich nie uwzględnia. Import też nie obsługuje dynamicznie nowych tabel.

## Rozwiązanie

Zastąpić statyczne listy tabel dynamicznym odpytywaniem `information_schema.tables` w schemacie `public`. Edge function automatycznie odkryje wszystkie tabele, wyeksportuje je, a przy imporcie przywróci w bezpiecznej kolejności (FK-aware).

## Zmiany w `supabase/functions/db-management/index.ts`

### Export (`export-data`)

1. Zamiast hardkodowanej listy, pobrać listę tabel dynamicznie:
   - Użyć RPC lub bezpośredniego zapytania: `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
   - Ponieważ SDK nie pozwala na surowe SQL — użyć `supabase.rpc()` z nową funkcją DB `get_public_tables()`
2. Dla każdej tabeli pobrać dane paginacyjnie (po 5000 rekordów, `range()`)
3. Dodać obiekt `_meta` do backupu:
   ```json
   {
     "_meta": { "version": 2, "created_at": "...", "tables": ["profiles", ...], "row_counts": { "profiles": 42, ... } },
     "profiles": [...],
     ...
   }
   ```

### Import (`import-data`)

1. Zdefiniować priorytety FK (tabele bazowe najpierw, zależne potem):
   - Tier 1 (brak FK): `permissions`, `groups`, `app_settings`, `branding_settings`, `branding_themes`, `registration_settings`, `smtp_settings`, `email_templates`, `auth_providers`, `app_setup_config`, `system_modules`, `webhook_events`
   - Tier 2 (→ profiles): `profiles`
   - Tier 3 (→ profiles + inne): `user_roles`, `user_groups`, `webhooks`, `notifications`
   - Tier 4 (→ webhooks): `webhook_logs`
   - Tier 5 (→ profiles): `audit_logs`, `setting_history`
   - Nieznane tabele: na końcu (tier 99)
2. Dla każdej tabeli z backupu: posortować wg tieru, upsert z `onConflict: "id"` (lub PK jeśli inny — `app_settings` → `"id"`, `webhook_events` → `"code"`)
3. Obsłużyć nieznane tabele z pliku backupu — po prostu spróbować upsert, zalogować błąd jeśli nie istnieją

### Migracja SQL

Dodać funkcję `get_public_tables()`:
```sql
CREATE OR REPLACE FUNCTION public.get_public_tables()
RETURNS TABLE(table_name text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT t.table_name::text
  FROM information_schema.tables t
  WHERE t.table_schema = 'public'
    AND t.table_type = 'BASE TABLE'
  ORDER BY t.table_name
$$;
```

### UI (`DatabaseSettingsPage.tsx`)

- Toast po eksporcie: wyświetlić liczbę tabel i wierszy (z `_meta`)
- Toast po imporcie: wyświetlić podsumowanie z logów

## Pliki do zmodyfikowania

| Plik | Zmiana |
|------|--------|
| Migracja SQL | Funkcja `get_public_tables()` |
| `supabase/functions/db-management/index.ts` | Dynamiczny eksport + FK-aware import |
| `src/pages/admin/settings/DatabaseSettingsPage.tsx` | Lepsze toasty z metadanymi |

