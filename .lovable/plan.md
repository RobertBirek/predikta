

# Plan: Przełączenie backupów na Edge Function (Lovable Cloud)

## Problem

Tab "Kopie zapasowe" wywołuje `/api/backups` — endpoint serwera Node.js, który wymaga pliku `RuntimeConfigStore` na dysku. W Lovable Cloud ten serwer nie działa, więc każde żądanie zwraca 503 `missing_runtime_config`.

Tymczasem edge function `db-management` już obsługuje `export-data` (eksport wszystkich tabel do JSON → upload do bucketu `backups`) i `import-data` (restore z JSON). Backup pliki już istnieją w buckecie `backups`.

## Rozwiązanie

Stworzyć alternatywną ścieżkę w `DatabaseSettingsPage` — gdy Node.js API nie jest dostępne (Lovable Cloud), używać `db-management` edge function + Supabase Storage API bezpośrednio.

### 1. Nowy helper: `src/lib/cloudBackupsApi.ts`

Prosty moduł obsługujący operacje backupowe przez edge function i storage:

- **`listCloudBackups()`** — `supabase.storage.from("backups").list()` → mapowanie plików na `BackupViewItem[]`
- **`createCloudBackup()`** — `supabase.functions.invoke("db-management", { body: { action: "export-data" } })`
- **`deleteCloudBackup(fileName)`** — `supabase.storage.from("backups").remove([fileName])`
- **`downloadCloudBackup(fileName)`** — `supabase.storage.from("backups").download(fileName)` → Blob
- **`restoreCloudBackup(fileName)`** — pobranie JSON z bucketu → `supabase.functions.invoke("db-management", { body: { action: "import-data", backup_data } })`

### 2. Zmiana w `DatabaseSettingsPage.tsx`

- Na mount: próba `listBackups()` (Node API). Jeśli rzuci błąd (503 / fetch fail) → fallback na `listCloudBackups()`
- Ustawić flagę `useCloudMode: boolean`
- Gdy `useCloudMode === true`:
  - `handleExport` → `createCloudBackup()`
  - `handleDownloadBackup` → `downloadCloudBackup()`
  - `handleDeleteBackup` → `deleteCloudBackup()`
  - `handleRestore` → `restoreCloudBackup()`
  - Ukryć `setDefault` (brak katalogu w Cloud mode)

### 3. Zmiana w `DatabaseBackupsTab.tsx`

- Dodać opcjonalny prop `hideSetDefault?: boolean` — ukrycie kolumny/przycisku "Domyślny" w trybie Cloud (brak backup_catalog)

### 4. Zmiana w `BackupDetailsSheet.tsx`

- Ukrycie przycisku "Ustaw jako domyślny" gdy `hideSetDefault`

## Pliki do zmodyfikowania / utworzenia

| Plik | Zmiana |
|------|--------|
| `src/lib/cloudBackupsApi.ts` | **Nowy** — operacje backup przez edge function + storage |
| `src/pages/admin/settings/DatabaseSettingsPage.tsx` | Auto-detect Cloud mode, fallback na cloud API |
| `src/pages/admin/settings/database/DatabaseBackupsTab.tsx` | Prop `hideSetDefault` |
| `src/pages/admin/settings/database/BackupDetailsSheet.tsx` | Prop `hideSetDefault` |

Bez zmian w edge functions — `db-management` już obsługuje export-data i import-data.

