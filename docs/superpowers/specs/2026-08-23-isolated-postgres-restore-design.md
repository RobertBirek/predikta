# Isolated PostgreSQL Restore Drill

**Data:** 2026-08-23  
**Status:** zaakceptowany projekt

## Cel

Restore drill ma potwierdzić, że podpisany backup Predikty można odtworzyć do świeżej, całkowicie izolowanej instancji `supabase/postgres`, do pustej bazy `predikta_restore_drill` utworzonej z `template0`.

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

- używa `postgres` wyłącznie jako bootstrapowej bazy control,
- przed fetcherem runner tworzy dokładnie raz literalną pustą bazę `predikta_restore_drill` jako `supabase_admin`, z `OWNER supabase_admin TEMPLATE template0`,
- nie usuwa i nie używa ponownie istniejącej bazy docelowej,
- nie publikuje portów,
- nie montuje produkcyjnego `DATA_ROOT`, storage, runtime config, certyfikatów ani klucza pgsodium,
- używa losowego hasła i JWT przeznaczonych tylko dla runu,
- należy wyłącznie do sieci `internal: true`,
- nie ma egressu ani dostępu do sieci produkcyjnych,
- ma limity CPU, pamięci, PID oraz `PGDATA` na tmpfs z `size`, `mode=0700` i `noswap`,
- ma `pg_cron` dostępny dla `predikta_restore_drill`, ale wyłączone wykonywanie background jobs,
- ustawia `app.settings.jwt_secret` oraz `app.settings.jwt_exp` jako klastrowe GUC scratch, aby target dziedziczył ustawienia sesyjne bez udostępniania JWT runnerowi.

`RESTORE_DRILL_POSTGRES_TMPFS_BYTES=8589934592` ogranicza PGDATA, a `RESTORE_DRILL_PAYLOAD_TMPFS_BYTES=2147483648` ogranicza payload. Wrapper przyjmuje te wartości wyłącznie z `deploy/.env`, wymaga dodatnich liczb całkowitych i przed probe Docker sprawdza, czy `MemAvailable` hosta pokrywa sumę obu limitów.

Bezpieczeństwo nie opiera się na nazwie bazy. Przed pierwszym SQL wrapper i runner sprawdzają:

- literalny host scratch,
- bazę control `postgres` przed prepare oraz target `predikta_restore_drill` po prepare,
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

Local-driver tmpfs zachowuje dane tylko wtedy, gdy co najmniej jeden kontener utrzymuje mount. Wrapper uruchamia runnera przed fetcherem i pozostawia go aktywnego do cleanupu. Runner montuje payload wyłącznie do odczytu, działa tylko w wewnętrznej sieci scratch i nie otrzymuje sekretów S3. Fetcher kończy pracę przed odczytem payloadu, więc po publikacji dumpu żaden proces z prawem zapisu nie pozostaje aktywny.

### Restore runner

Runner ma dostęp wyłącznie do prywatnej sieci scratch, losowych credentials DB i zweryfikowanego payloadu. Nie otrzymuje kluczy S3, kluczy backupu, tokenu audytu ani egressu.

Runner najpierw weryfikuje marker na control, fail-closed odrzuca istniejący target, tworzy stałym poleceniem `CREATE DATABASE predikta_restore_drill OWNER supabase_admin TEMPLATE template0`, a następnie weryfikuje marker na target. Dopiero wtedy wykonuje fazy:

```text
pg_restore --list > /tmp/restore-drill-toc.*/toc.list
pg_restore --section=pre-data --use-list=/tmp/restore-drill-toc.*/pre.list --verbose --exit-on-error --no-owner
psql -X --no-psqlrc -v ON_ERROR_STOP=1 --file restore-drill-bootstrap.sql
pg_restore --use-list=/tmp/restore-drill-toc.*/acl.list --verbose --exit-on-error --no-owner
pg_restore --section=data --verbose --exit-on-error --no-owner
pg_restore --section=post-data --verbose --exit-on-error --no-owner
```

TOC jest ograniczony rozmiarem i liczbą linii oraz filtrowany przez statyczny helper. `pre.list` komentuje tylko dokładnie jeden ACL `graphql_public FUNCTION graphql("operationName" text, query text, variables jsonb, extensions jsonb) supabase_admin`; `acl.list` zawiera tylko ten wpis. Jest to konieczne, ponieważ ACL należy do pre-data i bezpośrednio odwołuje się do wrappera, który bootstrap tworzy dopiero po pozostałym pre-data. Prywatny `/tmp` runnera jest tmpfs 16 MiB z trybem `0700` i UID/GID workera; pliki TOC są atomowe, `0600` i usuwane przez trap. Target jest zawsze świeżą bazą z `template0`, więc restore nie używa `--clean` ani `--if-exists`: te flagi próbowałyby usuwać nieistniejące obiekty. Bootstrap sprawdza target, `pg_graphql`, `graphql.resolve` i schemat `graphql_public`, a następnie tworzy tylko brakujący zgodny wrapper `graphql_public.graphql` oraz dołącza go do rozszerzenia. ACL wrappera GraphQL pochodzi z dumpa. Każdy błąd fazy lub bootstrapa zatrzymuje następne fazy. Cleanup obejmuje cały scratch tmpfs po drillu, a istniejący target jest błędem prepare, dlatego nie ma ścieżki reużycia bazy. Runner nie wykonuje `roles.sql`, nie toleruje błędów SQL i nie usuwa ani nie używa ponownie żadnej bazy.

Po fazach restore dedykowany bootstrap normalizuje po restore wyłącznie minimalne, bezpośrednie i nieprzenoszalne `USAGE` dla schematów `auth` i `storage` oraz DML dla `auth.users`, `storage.buckets` i `storage.objects`. Właścicielem tych trzech relacji pozostaje `supabase_admin`: kontrakt TOC potwierdza oczekiwanego właściciela, a proces nie odtwarza ownera źródłowego ani nie wykonuje `ALTER OWNER`. Verifier odrzuca `PUBLIC`, `anon`, `authenticated`, `service_role`, prawa z opcją dalszego nadania, ACL kolumnowe oraz każdy bezpośredni lub przechodni membership łączący role aplikacyjne z rolami technicznymi w obu kierunkach.

### Wrapper i audit

Hostowy wrapper zarządza blokadą, run ID, zasobami Compose, preflightem, timeoutem oraz cleanupem.

Wrapper wykonuje tryby `--check-db`, `--backup-id-hash` oraz pełny restore przez `compose exec` w aktywnym runnerze. Wynik `--backup-id-hash` trafia najpierw do zmiennej kandydującej. Wrapper przypisuje go do stanu audytu dopiero po udanym zakończeniu runnera i sprawdzeniu formatu `64 × [a-f0-9]`. Błąd runnera pozostawia `backup_id_hash=null`, dzięki czemu terminalny raport i recovery zachowują prawidłowy kontrakt outboxa.

Wrapper przechowuje trwały stan lifecycle i zredagowaną diagnostykę w `${DATA_ROOT}/restore-drill-state/<instance>/`. `DATA_ROOT` i katalog stanu należą do operatora uruchamiającego wrapper; katalog instancji ma tryb `0700`, a marker, diagnostyka i locki `0600`. Worker backupów nie montuje tego katalogu i nie może modyfikować outboxa ani diagnostyki. `${DATA_ROOT}/backup-health` pozostaje współdzielonym katalogiem zagregowanego monitoringu i nie przechowuje prywatnego stanu drillu.

Wrapper nie przenosi automatycznie niepotwierdzonych markerów ze starego `${DATA_ROOT}/backup-health/restore-drill-outbox/<instance>/`. Niepusty stary outbox blokuje start oraz recovery i wymaga kontrolowanej procedury operatora. Pusty stary katalog nie jest źródłem stanu.

Audit `backup.restore_drill_started` powstaje po statycznym preflightcie, walidacji renderowanej konfiguracji i instalacji trapów, ale przed uruchomieniem scratch DB oraz pierwszym SQL. Terminalny audit `backup.restore_drill_succeeded` lub `backup.restore_drill_failed` powstaje dopiero po potwierdzeniu cleanupu wszystkich oznaczonych zasobów. Brak audytu oznacza niepowodzenie runu.

## Przepływ

1. Wrapper wymaga `--confirm-scratch`, podwójnego opt-in i blokady per instancja.
2. Wrapper tworzy run ID, losowe credentials i waliduje konfigurację tmpfs oraz `MemAvailable` hosta.
3. Wrapper zapisuje audit `started` przed uruchomieniem scratch DB i pierwszym SQL.
4. Wrapper uruchamia izolowany scratch cluster oraz aktywnego runnera, który utrzymuje mount payloadu tylko do odczytu. Następnie weryfikuje kontenery, mounty, sieci oraz marker control.
5. Po readiness trzech ról inicjalizacyjnych, `_supabase`, `_realtime` i superusera `supabase_admin`, runner tworzy oraz weryfikuje wyłącznie w efemerycznym control PostgreSQL statyczną rolę `supabase_realtime_admin` i członkostwo `postgres` bez `ADMIN OPTION`. Następnie tworzy i weryfikuje pusty target `predikta_restore_drill`; brak prepare albo istniejący target kończy run przed fetcherem. Rola jest potrzebna tylko do ACL dumpa, ponieważ drill nie uruchamia ani nie testuje usługi Realtime.
6. Fetcher pobiera oraz weryfikuje backup `scratch_full_v1`.
7. Runner filtruje TOC na prywatnym tmpfs, wykonuje pre-data bez jednego ACL wrappera, bootstrap kompatybilności `pg_graphql`, pojedynczy delayed ACL oraz data i post-data.
8. Walidator wykonuje testy akceptacyjne PostgreSQL, w tym sygnaturę, ownera, membership rozszerzenia oraz ACL `EXECUTE` wrappera GraphQL.
9. Wrapper zatrzymuje i usuwa runnera, fetchera, DB, sieci, wolumen oraz cały tmpfs.
10. Wrapper sprawdza brak zasobów i plaintextów dla run ID.
11. Wrapper zapisuje terminalny wynik po zweryfikowanym cleanupie i usuwa prywatny marker dopiero po potwierdzonym ACK backendu.

## Weryfikacja PostgreSQL

Sukces wymaga:

- zgodnych podpisanych liczników krytycznych tabel,
- obecności schematów `public`, `auth`, `storage`, `_realtime`, `extensions` i `supabase_functions`,
- obecności tabel aplikacyjnych, `auth.users`, `storage.buckets` i `storage.objects`,
- aktywnego RLS zgodnie z oczekiwaną allowlistą,
- triggerów `trg_prevent_last_super_admin_loss` i `trg_prevent_last_auth_provider_disabled`,
- braku prawa INSERT do `audit_logs` dla `authenticated`,
- właściwych ACL dla `anon`, `authenticated`, `service_role` i ról technicznych Supabase,
- dokładnych ograniczonych atrybutów oraz członkostwa bez `ADMIN OPTION` efemerycznej roli `supabase_realtime_admin`,
- obecności wymaganych rozszerzeń,
- ustawień JWT dotyczących scratch `predikta_restore_drill`,
- wyłączonych zadań `pg_cron`,
- pustych tabel operacyjnych wykluczonych z danych,
- zgodnej historii migracji.

Raport jawnie zapisuje `services_tested=false`, `storage_files_restored=false` i `vault_decryption_tested=false`. Drill nie testuje usług Auth, REST, Storage ani Realtime i nie testuje odszyfrowania Vault; bootstrap GraphQL nie zmienia tego zakresu.

## Błędy i cleanup

Każdy błąd podpisu, manifestu, limitu, `pg_restore`, walidacji albo audytu kończy run jako failed. Diagnostyka zawiera wyłącznie run ID, etap, bezpieczny kod błędu i zredagowany komunikat.

Cleanup nie wykonuje `DROP DATABASE`. Usuwa cały oznaczony projekt scratch, w tym tmpfs zawierający control i target. Po `SIGKILL` operator używa trybu recovery, który usuwa wyłącznie zasoby z poprawnymi etykietami instancji i run ID oraz zweryfikowane katalogi robocze.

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
