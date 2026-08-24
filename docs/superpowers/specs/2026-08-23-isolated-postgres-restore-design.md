# Isolated PostgreSQL Restore Drill

**Data:** 2026-08-23  
**Status:** zaakceptowany projekt

## Cel

Restore drill ma potwierdzić, że podpisany backup Predikty można odtworzyć do świeżej, całkowicie izolowanej instancji `supabase/postgres`, do jej głównej bazy `postgres`.

Zakres tej iteracji obejmuje PostgreSQL: schemat, dane, ACL, RLS, triggery, rozszerzenia i ustawienia per-database. Nie obejmuje uruchamiania usług Auth, REST, Storage ani Realtime. Nie odtwarza plików Storage ani produkcyjnych sekretów Vault.

## Profil backupu

Producer dostanie profil `scratch_full_v1`. Profil tworzy `database.dump` przez `pg_dump --format=custom`.

Dump:

- zachowuje pełny schemat bazy `postgres`,
- zachowuje ACL,
- nie odtwarza właścicieli ze źródła,
- zawiera dane aplikacyjne i Supabase,
- zachowuje definicje tabel operacyjnych,
- pomija wyłącznie dane tabel operacyjnych przez `--exclude-table-data`.

Tabele bez danych w tym profilu:

- `public.app_releases`,
- `public.audit_logs`,
- `public.backup_catalog`,
- `public.connection_profiles_meta`,
- `public.migration_jobs`,
- `public.restore_jobs`.

Nocny `backup-nightly` pozostaje przy `BACKUP_RESTORE_PROFILE=runtime_live_v1`. Operator tworzy `scratch_full_v1` wyłącznie przed kontrolowanym drillem. Backup przeznaczony dla pełnego drillu deklaruje `restore_profile=scratch_full_v1`, zawiera `database.dump` w podpisanym manifeście i trafia do S3 pod prefiksem `scratch-full_`.

## Izolowana instancja

Każdy run tworzy nowy projekt Compose, prywatną sieć i unikalny local-driver tmpfs dla `PGDATA`. Scratch używa tego samego obrazu `supabase/postgres` oraz init scripts co produkcyjna usługa `db`.

Scratch DB:

- używa literalnej bazy `postgres`,
- nie publikuje portów,
- nie montuje produkcyjnego `DATA_ROOT`, storage, runtime config, certyfikatów ani klucza pgsodium,
- używa losowego hasła i JWT przeznaczonych tylko dla runu,
- należy wyłącznie do sieci `internal: true`,
- nie ma egressu ani dostępu do sieci produkcyjnych,
- ma limity CPU, pamięci, PID oraz `PGDATA` na tmpfs z `size`, `mode=0700` i `noswap`,
- ma `pg_cron` dostępny, ale wyłączone wykonywanie background jobs.

`RESTORE_DRILL_POSTGRES_TMPFS_BYTES=8589934592` ogranicza PGDATA, a `RESTORE_DRILL_PAYLOAD_TMPFS_BYTES=2147483648` ogranicza payload. Wrapper przyjmuje te wartości wyłącznie z `deploy/.env`, wymaga dodatnich liczb całkowitych i przed probe Docker sprawdza, czy `MemAvailable` hosta pokrywa sumę obu limitów.

Bezpieczeństwo nie opiera się na nazwie bazy. Przed pierwszym SQL wrapper i runner sprawdzają:

- literalny host scratch,
- bazę `postgres`,
- losowy marker runu zapisany w konfiguracji serwera,
- etykiety projektu, serwisu i run ID,
- oczekiwany obraz,
- unikalny named volume,
- brak portów i produkcyjnych mountów,
- wyłącznie prywatną sieć scratch.

## Rozdzielenie odpowiedzialności

### Fetcher

Fetcher jest jedynym komponentem scratch z zewnętrznym egress i używa go do S3 oraz ma klucze pobrania, odszyfrowania i podpisu. Compose nie egzekwuje allowlisty domen docelowych. Fetcher pobiera artefakt strumieniowo, egzekwuje limity, weryfikuje format archiwum, HMAC, checksums i manifest. Nie ma dostępu do scratch DB.

Po poprawnej weryfikacji zapisuje `database.dump` oraz marker integralności do współdzielonego tmpfs. Tmpfs jest dostępny dla runnera tylko do odczytu i znika podczas cleanupu.

### Restore runner

Runner ma dostęp wyłącznie do prywatnej sieci scratch, losowych credentials DB i zweryfikowanego payloadu. Nie otrzymuje kluczy S3, kluczy backupu, tokenu audytu ani egressu.

Runner wykonuje:

```text
pg_restore --clean --if-exists --exit-on-error --no-owner
```

Nie wykonuje `roles.sql`, nie toleruje błędów SQL i nie usuwa bazy `postgres`.

### Wrapper i audit

Hostowy wrapper zarządza blokadą, run ID, zasobami Compose, preflightem, timeoutem oraz cleanupem.

Audit `backup.restore_drill_started` powstaje po statycznym preflightcie, walidacji renderowanej konfiguracji i instalacji trapów, ale przed uruchomieniem scratch DB oraz pierwszym SQL. Terminalny audit `backup.restore_drill_succeeded` lub `backup.restore_drill_failed` powstaje dopiero po potwierdzeniu cleanupu wszystkich oznaczonych zasobów. Brak audytu oznacza niepowodzenie runu.

## Przepływ

1. Wrapper wymaga `--confirm-scratch`, podwójnego opt-in i blokady per instancja.
2. Wrapper tworzy run ID, losowe credentials i waliduje konfigurację tmpfs oraz `MemAvailable` hosta.
3. Wrapper zapisuje audit `started` przed uruchomieniem scratch DB i pierwszym SQL.
4. Wrapper uruchamia izolowany scratch cluster i weryfikuje kontener, mounty, sieci oraz marker.
5. Fetcher pobiera oraz weryfikuje backup `scratch_full_v1`.
6. Runner wykonuje `pg_restore` do scratch `postgres`.
7. Walidator wykonuje testy akceptacyjne PostgreSQL.
8. Wrapper zatrzymuje i usuwa runnera, fetchera, DB, sieci, wolumen oraz tmpfs.
9. Wrapper sprawdza brak zasobów i plaintextów dla run ID.
10. Wrapper zapisuje terminalny wynik po zweryfikowanym cleanupie.

## Weryfikacja PostgreSQL

Sukces wymaga:

- zgodnych podpisanych liczników krytycznych tabel,
- obecności schematów `public`, `auth`, `storage`, `_realtime`, `extensions` i `supabase_functions`,
- obecności tabel aplikacyjnych, `auth.users`, `storage.buckets` i `storage.objects`,
- aktywnego RLS zgodnie z oczekiwaną allowlistą,
- triggerów `trg_prevent_last_super_admin_loss` i `trg_prevent_last_auth_provider_disabled`,
- braku prawa INSERT do `audit_logs` dla `authenticated`,
- właściwych ACL dla `anon`, `authenticated`, `service_role` i ról technicznych Supabase,
- obecności wymaganych rozszerzeń,
- ustawień JWT dotyczących scratch `postgres`,
- wyłączonych zadań `pg_cron`,
- pustych tabel operacyjnych wykluczonych z danych,
- zgodnej historii migracji.

Raport jawnie zapisuje `services_tested=false`, `storage_files_restored=false` i `vault_decryption_tested=false`. Drill nie testuje usług Auth, REST, Storage ani Realtime i nie testuje odszyfrowania Vault.

## Błędy i cleanup

Każdy błąd podpisu, manifestu, limitu, `pg_restore`, walidacji albo audytu kończy run jako failed. Diagnostyka zawiera wyłącznie run ID, etap, bezpieczny kod błędu i zredagowany komunikat.

Cleanup nie wykonuje `DROP DATABASE postgres`. Usuwa cały oznaczony projekt scratch. Po `SIGKILL` operator używa trybu recovery, który usuwa wyłącznie zasoby z poprawnymi etykietami instancji i run ID oraz zweryfikowane katalogi robocze.

Terminalny sukces nie może powstać, dopóki istnieje kontener, sieć, wolumen, tmpfs, plik sekretów albo plaintext związany z runem.

## Kontrolowany drill

Operator najpierw aplikuje migracje. Nie uruchamia ręcznego `psql` ani restore wobec produkcyjnej bazy.

Tworzenie artefaktu dla drillu:

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm \
  -e BACKUP_CRON_ONCE=true \
  -e BACKUP_RESTORE_PROFILE=scratch_full_v1 \
  backup-nightly
```

Przy skonfigurowanym S3 uploader zapisuje artefakt pod prefiksem `scratch-full_`. Następnie operator uruchamia wyłącznie wrapper:

```bash
RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true \
  ./deploy/scripts/run-restore-drill.sh --confirm-scratch
```

Sukces wrappera wymaga w stanie health wartości `drill_last_result=success`, `drill_cleanup_last_result=success` i `drill_audit_last_result=success` oraz braku zasobów i plaintextów runu. Operator osobno akceptuje zdrowie produkcyjnego Compose po wrapperze:

```bash
./deploy/scripts/check-stack-health.sh
docker compose --env-file deploy/.env -f deploy/compose.yaml ps
```

Wrapper nie gwarantuje zdrowia produkcyjnego Compose. Po przerwaniu hosta lub `SIGKILL` operator sprawdza brak aktywnego drillu, a potem uruchamia:

```bash
./deploy/scripts/run-restore-drill.sh --recover-scratch
```

## Testy

Testy automatyczne obejmują:

- odrzucenie produkcyjnego hosta, DSN, mountu, sieci i błędnego markera,
- odrzucenie profilu innego niż `scratch_full_v1`,
- błędny HMAC, checksum, traversal, nadmiarowy plik i przekroczone limity,
- brak dostępu fetchera do DB,
- brak egressu i sekretów produkcyjnych w runnerze,
- niewykonywanie `roles.sql`,
- błąd `pg_restore` bez terminalnego sukcesu,
- RLS, ACL, triggery bezpieczeństwa, rozszerzenia i liczniki,
- timeout, `SIGTERM`, brak miejsca i recovery po osieroconym runie,
- terminalny audit dopiero po potwierdzonym cleanupie,
- brak zasobów i plaintextów po sukcesie oraz błędzie.

Kontrolowany test operacyjny powstanie dopiero po przejściu typecheck, lint, test, build i końcowego audytu bezpieczeństwa.

## Poza zakresem

- uruchamianie Auth, REST, Storage, Realtime i Kong,
- odtwarzanie plików Storage,
- odtwarzanie produkcyjnych haseł ról,
- odtwarzanie produkcyjnego klucza pgsodium lub sekretów Vault,
- fizyczny backup `PGDATA`,
- wdrożenie odtworzonej instancji jako produkcyjnej,
- automatyczne włączenie harmonogramu przed udanym kontrolowanym drillem.
