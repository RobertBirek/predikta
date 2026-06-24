<!-- Ten dokument opisuje AdminCore foundation używany przez Prediktę. Ścieżki i nazwy techniczne zachowują historyczną zgodność. -->

# ADMINCORE_DATABASE_SETTINGS_AUDIT.md

## Cel

Stan wiedzy po audycie widoku `/admin/settings/database` oraz obszaru backup/restore.

Dokument opisuje aktualne decyzje, wdrożone zmiany i dalsze zalecenia. Nie zastępuje runbooka operacyjnego backup/restore.

## Decyzje projektowe

- zakładka migracji bazy została usunięta z UI `/admin/settings/database`
- migracje bazy nie powinny być wykonywane z ogólnego panelu ustawień
- migracje mają być obsługiwane przez proces deploymentowy albo osobny kontrolowany runbook
- backup/restore to operacje wysokiego ryzyka i są dostępne tylko dla `super_admin`
- zwykły `admin` powinien mieć wyłącznie read-only podgląd statusu bazy
- restore musi wymagać jawnego potwierdzenia operacji destrukcyjnej
- historia restore powinna być widoczna w UI, bo jest podstawowym punktem diagnostycznym po nieudanym przywracaniu

## Aktualny stan UI

### `/admin/settings/database`

- widok pobiera status aktywnego połączenia przez bootstrap API
- widok rozróżnia `super_admin` i pozostałe role przez `useUserRole`
- `super_admin` widzi:
  - overview bazy
  - kopie zapasowe
  - restore
- zwykły `admin` widzi:
  - overview bazy
  - komunikat, że operacje bazodanowe wymagają `super_admin`
- zakładka `Migracja` nie jest renderowana
- akcje `Utwórz backup`, `Załaduj seed`, `Kopie zapasowe` i `Przywracanie` nie są dostępne dla zwykłego admina

### Backup details

- szczegóły backupu pokazują wyłącznie metadane faktycznie dostępne z API
- usunięto placeholdery liczby tabel i liczby rekordów
- restore z listy backupów wymaga osobnego potwierdzenia w dialogu

### Restore tab

- restore z pliku i restore z istniejącego backupu używają wspólnego flow potwierdzenia
- aktywny restore pokazuje postęp i logi
- UI pokazuje historię ostatnich restore jobs
- historia restore zawiera status, datę, identyfikator backupu i ostatni log albo błąd

## Aktualny stan API

### Backup endpoints

- `POST /api/backups/create` tworzy backup
- `GET /api/backups` zwraca listę backupów
- `GET /api/backups/:id` zwraca szczegóły backupu
- `DELETE /api/backups/:id` usuwa backup
- `GET /api/backups/:id/download` pobiera archiwum backupu
- `POST /api/backups/:id/set-default` ustawia backup jako domyślny template
- `POST /api/backups/:id/restore` zleca restore z istniejącego backupu

### Upload i restore jobs

- `POST /api/backups/uploads` przyjmuje upload archiwum z limitem `BACKUP_UPLOAD_MAX_BYTES`
- `POST /api/backups/uploads/:uploadId/restore` zleca restore z uploadu
- `GET /api/backups/jobs?limit=10` zwraca historię restore jobs
- `GET /api/backups/jobs/:jobId` zwraca szczegóły pojedynczego restore joba

## Aktualny stan zabezpieczeń

- backend wymaga kontekstu admina dla endpointów `/api/backups/*`
- widok UI ogranicza operacje backup/restore do `super_admin`
- upload backupu ma limit rozmiaru
- `uploadId` restore z uploadu jest walidowany jako UUID
- nieprawidłowy `uploadId` zwraca błąd `invalid_upload_id`
- delete backupu usuwa najpierw rekord katalogu, a potem plik archiwum
- dzięki temu unikamy stanu, w którym katalog wskazuje na plik usunięty mimo nieudanego delete po stronie DB
- restore jest blokowany przez preflight dla backupów niezgodnych z aktualnym profilem

## Aktualny stan testów

Dodane albo zaktualizowane testy obejmują:

- brak zakładki `Migracja` w `/admin/settings/database`
- ograniczenie backup/restore do `super_admin`
- read-only overview dla zwykłego admina
- brak natychmiastowego restore po kliknięciu akcji w szczegółach backupu
- wymagane potwierdzenie restore
- walidację `uploadId` w restore z uploadu
- poprawki stabilności testów Google OAuth i aktywacji brandingu

Ostatnia pełna walidacja w trakcie audytu:

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run`

Wynik: wszystkie powyższe komendy przeszły.

## Zalecenia do zamknięcia tematu backupów

Te punkty są sensowne jako dalszy backlog, ale nie blokują zamknięcia obecnego zakresu backup/restore.

### 1. Retencja backupów i uploadów

Warto dodać politykę retencji:

- maksymalna liczba backupów per instancja
- maksymalny wiek uploadów tymczasowych
- automatyczny cleanup niedokończonych uploadów
- jawne logowanie usunięć retencyjnych

Priorytet: średni.

### 2. Pełniejsze logi restore w UI

Obecnie UI pokazuje ostatni log albo błąd. Docelowo można dodać:

- drawer ze wszystkimi logami joba
- filtrowanie logów po typie
- kopiowanie logów do schowka
- łatwiejszą diagnostykę nieudanego restore

Priorytet: niski do średniego.

### 3. Test integracyjny `/api/backups/jobs`

Warto dodać test endpointu historii restore jobs, żeby zabezpieczyć kontrakt API:

- limit domyślny
- limit maksymalny
- mapowanie `backup_label` i `backup_key`
- brak restore jobs

Priorytet: średni.

### 4. Monitoring i alerting

Po wdrożeniu produkcyjnym warto alertować:

- nieudany backup
- nieudany restore
- brak backupu w ostatnim oknie czasowym
- przekroczenie przestrzeni na wolumenie backupów

Priorytet: średni dla produkcji, niski dla lokalnego MVP.

## Zalecenie końcowe

Temat backupów można zamknąć na poziomie UI i operacyjnego MVP.

Obecny zakres spełnia najważniejsze wymagania:

- brak ryzykownej migracji bazy w panelu settings
- operacje destrukcyjne tylko dla `super_admin`
- restore wymaga potwierdzenia
- backup details nie pokazują fikcyjnych metryk
- backend ma podstawowe hardeningi dla upload restore i delete
- historia restore jest dostępna w UI
- testy regresyjne obejmują kluczowe zachowania

Kolejny etap powinien dotyczyć retencji, monitoringu albo osobnego runbooka migracji, nie dalszego rozszerzania podstawowego UI backupów.
