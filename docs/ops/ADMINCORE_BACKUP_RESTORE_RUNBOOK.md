<!-- Ten dokument opisuje AdminCore foundation używany przez Prediktę. Ścieżki i nazwy techniczne zachowują historyczną zgodność. -->

# ADMINCORE_BACKUP_RESTORE_RUNBOOK.md

## Cel

Powtarzalna procedura tworzenia, weryfikacji i odtwarzania backupów AdminCore po wdrożeniu live restore profile `runtime_live_v1`.

## Kontrakt operacyjny

- operacje backup/restore są dostępne wyłącznie dla roli `super_admin`
- UI `/admin/settings/database` nie udostępnia migracji bazy; migracje wykonuj przez procedury deploymentowe albo osobny, kontrolowany runbook
- zwykły `admin` ma w UI wyłącznie read-only overview statusu bazy
- restore z listy backupów oraz restore z uploadu wymagają jawnego potwierdzenia operacji destrukcyjnej
- UI pokazuje historię ostatnich restore jobs jako podstawowy punkt diagnostyczny
- endpoint uploadu backupu ma limit `BACKUP_UPLOAD_MAX_BYTES`
  - domyślnie `52428800` B (`50 MiB`)
- live restore akceptuje tylko backupy oznaczone w manifeście jako:
  - `live_restore_safe=true`
  - `restore_profile=runtime_live_v1`
- starsze archiwa są blokowane przez preflight i mają status `incompatible`
- runtime live restore nie przywraca ról PostgreSQL
- runtime live restore wyklucza z dumpa tabele sterujące:
  - `public.app_releases`
  - `public.audit_logs`
  - `public.backup_catalog`
  - `public.connection_profiles_meta`
  - `public.migration_jobs`
  - `public.restore_jobs`
- restore storage ma semantykę exact-ish:
  - usuwa obiekty spoza backupu
  - odtwarza pliki z archiwum
  - loguje mismatch widoczności istniejącego bucketu względem backupu

## Lokalny development

- przy `npm run dev` endpointy `/api/backups/*` obsługuje hostowy proces Node
- hostowy proces musi mieć działający `BACKUP_PG_DSN`
- domyślny lokalny DSN w repo wskazuje na `127.0.0.1:15433`
- `deploy/compose.yaml` publikuje lokalnego Postgresa na `127.0.0.1:${POSTGRES_HOST_PORT:-15433}`

## Po wdrożeniu tej zmiany

1. Zaloguj się jako `super_admin`.
2. Utwórz nowy backup z UI lub przez `/api/backups/create`.
3. Potwierdź, że nowy backup jest widoczny jako `compatible`.
4. Nie używaj do live restore starszych archiwów utworzonych przed profilem `runtime_live_v1`.

## Aktualny stan panelu database settings

- zakładka `Migracja` została usunięta z `/admin/settings/database`
- frontendowe moduły migracji zostały usunięte z widoku settings
- backendowy obszar migracji nie jest częścią tego runbooka
- backup details pokazują tylko realne metadane zwracane przez API
- przywracanie z backupu w details sheet nie uruchamia restore bez dodatkowego potwierdzenia
- historia restore jobs jest pobierana przez `GET /api/backups/jobs?limit=10`
- po zakończonym restore UI odświeża listę backupów i historię restore
- dalsze rekomendacje są opisane w [ADMINCORE_DATABASE_SETTINGS_AUDIT.md](ADMINCORE_DATABASE_SETTINGS_AUDIT.md)

## Procedura create backup

1. Sprawdź miejsce na wolumenie `DATA_ROOT/backups`.
2. Zaloguj się jako `super_admin`.
3. Uruchom `Utwórz backup`.
4. Potwierdź w UI lub API:
   - wpis w `backup_catalog`
   - poprawny rozmiar archiwum
   - `app_version` i `db_schema_version`
   - status `compatible`
5. Zachowaj identyfikator backupu i znacznik czasu do audytu release.

## Procedura restore do środowiska testowego

1. Przygotuj odrębne środowisko testowe z tym samym kodem aplikacji i zgodnym schematem DB.
2. Zaloguj się jako `super_admin`.
3. Wybierz tylko backup oznaczony jako `compatible`.
4. Uruchom restore i śledź `restore_jobs`.
5. Po zakończeniu zweryfikuj:
   - status joba: `succeeded`
   - brak błędów w `result_json.logs`
   - możliwość logowania użytkownika testowego
   - obecność rekordów krytycznych w bazie
   - zgodność plików storage z oczekiwanym stanem

## Checklist testu operacyjnego po wdrożeniu

- `create backup` działa dla `super_admin`
- zwykły `admin` nie widzi backup/restore w UI
- upload archiwum > limit zwraca `413`
- nowy backup jest oznaczony jako `compatible`
- stary backup jest oznaczony jako `incompatible`
- restore do środowiska testowego kończy się `succeeded`
- po restore storage nie zawiera nadmiarowych obiektów spoza backupu
- audit log zawiera `backup.created`, `backup.restore_requested`, `backup.restore_finished` lub `backup.restore_failed`

## Ryzyka i uwagi

- live restore jest nadal operacją destrukcyjną i nie powinien być uruchamiany bez świeżego backupu
- mismatch `public` dla istniejącego bucketu jest obecnie logowany, ale restore nie przełącza widoczności bucketu
- jeśli archiwum ma być większe niż `50 MiB`, trzeba jawnie ustawić `BACKUP_UPLOAD_MAX_BYTES` i zweryfikować także limit reverse proxy

## Powiązane dokumenty

- [DEPLOYMENT.md](../DEPLOYMENT.md)
- [ADMINCORE_RELEASE_PROCESS.md](ADMINCORE_RELEASE_PROCESS.md)
- [ADMINCORE_DOCKER_AUDIT.md](ADMINCORE_DOCKER_AUDIT.md)
