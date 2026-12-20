# Deploy Predikta

Repo zawiera docelowy, wersjonowany template stacka Docker Compose dla Predikty (foundation: AdminCore).

## Szybki start

```bash
cp .env.example .env
./scripts/generate-secrets.sh
docker compose --env-file .env up -d --build
```

## Provisioning nowej instancji

V1 używa manifestu instancji i factory uruchamianego z checkoutu repo:

```bash
npm run instance:provision -- --manifest instances/example.instance.yaml
```

Factory:

- renderuje `deploy/.env` z manifestu,
- generuje sekrety,
- uruchamia compose z `compose.override.yaml`,
- aplikuje migracje,
- sprawdza bootstrap i smoke test.

Pełny runbook: `docs/ops/ADMINCORE_INSTANCE_VPS_RUNBOOK.md`

Domyślne URL-e lokalne:

- aplikacja: `http://admincore.localhost:8080`
- Supabase gateway: `http://supabase.localhost:8000`
- Studio: `http://127.0.0.1:3000` po włączeniu profilu `admin`

Uwaga: `VITE_SUPABASE_PUBLISHABLE_KEY` może być tym samym JWT co `ANON_KEY`, ale `SUPABASE_PUBLISHABLE_KEY` w warstwie Kong zostaw puste, jeśli nie używasz osobnych opaque API keys.

`admincore-api` korzysta z `SUPABASE_INTERNAL_URL=http://kong:8000` do wewnętrznych wywołań Supabase REST/Auth. Publiczny `VITE_SUPABASE_URL` nadal musi być osiągalny z przeglądarki.

Sekrety integracji płatności ustawiaj tylko w `.env`/runtime:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `BUYMEACOFFEE_WEBHOOK_SECRET`

Sekret integracji LOTTO OpenAPI ustawiaj tylko w `.env`/runtime:

- `LOTTO_API_KEY`

Automatyczny sync wyników działa przez 4 workery Compose korzystające z `deploy/scripts/sync-draws-cron.sh`:

- `draws-sync-nightly` - `03:05` CET, full sync: `sync-current` (7d) + `sync-prizes` + `sync-jackpots` + `sync-highest-wins`
- `draws-sync-day` - `14:15` CET, łapie popołudniowe losowania `Multi Multi` i `Kaskada`
- `draws-sync-eve` - `22:30` CET, łapie wszystkie gry wieczorne (Eurojackpot, Lotto, Lotto Plus, Mini Lotto, Ekstra Pensja, Ekstra Premia, Kaskada)
- `draws-sync-fast` - co `900s` (15 min), `trigger-sync` tylko dla `Keno` i `Szybkie 600`

Worker wymaga odpowiedzi JSON ze statusem `completed` i bez niepowodzeń w `totals.failed`. Sam kod HTTP 200 nie oznacza sukcesu. Przy błędzie tryb jednorazowy zwraca kod 1, a cykliczny zgłasza niepowodzenie w logu i zachowuje harmonogram. Test żywotności kontenera nie potwierdza świeżości wyników.

Zapis wyników i przeliczenie statystyk to osobne operacje. Po błędzie statystyk część danych może już być zapisana. Ponów ten sam zakres i zweryfikuj zadanie oraz `computed_at` w `draw_stats_snapshots`. Przy braku zmian synchronizacja może pominąć przeliczenie po sprawdzeniu daty i liczby losowań, ostatniego zapisu oraz późniejszych nieudanych zadań.

Zmienne środowiskowe:

- `DRAW_SYNC_CRON_TZ`
- `DRAW_SYNC_NIGHTLY_HOUR`, `DRAW_SYNC_NIGHTLY_MINUTE`, `DRAW_SYNC_NIGHTLY_LOOKBACK`
- `DRAW_SYNC_DAY_HOUR`, `DRAW_SYNC_DAY_MINUTE`, `DRAW_SYNC_DAY_LOOKBACK`
- `DRAW_SYNC_EVE_HOUR`, `DRAW_SYNC_EVE_MINUTE`, `DRAW_SYNC_EVE_LOOKBACK`
- `DRAW_SYNC_FAST_INTERVAL`, `DRAW_SYNC_FAST_LOOKBACK`, `DRAW_SYNC_FAST_GAMES`
- `DRAW_SYNC_CRON_ONCE=true` wymusza pojedyncze uruchomienie workera do testów manualnych

Przykład manualnego testu jednorazowego przebiegu:

```bash
DRAW_SYNC_CRON_ONCE=true docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm draws-sync-nightly
```

Monitoring sync-jobów:

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml exec db \
  psql -U postgres -d postgres -c "
    select job_type, status, records_created, records_updated, records_skipped, created_at, finished_at
    from draw_sync_jobs
    order by created_at desc
    limit 20;
  "
```

Skrót lokalny:

```bash
./deploy/scripts/monitor-draw-sync.sh
```

## Profile opcjonalne

- `admin` - `studio`, `meta`, `analytics`
- `observability` - `analytics`

Przykład:

```bash
COMPOSE_PROFILES=admin docker compose --env-file .env up -d --build
```

## Struktura danych

- `volumes/postgres` - dane PostgreSQL
- `volumes/storage` - pliki storage
- `volumes/runtime` - tmp runtime i pliki migracyjne
- `volumes/runtime-config` - zaszyfrowany runtime config
- `volumes/backups` - backupy aplikacyjne i opsowe
- `volumes/logs` - logi pomocnicze skryptów/usług
- `volumes/snippets` - snippets Studio

## Skrypty

- `scripts/generate-secrets.sh` - generuje bezpieczne sekrety do `.env`
- `scripts/init-instance.sh` - przygotowuje katalogi i lokalną instancję
- `scripts/apply-migrations.sh` - aplikuje migracje SQL z repo do kontenera `db` (w tym moduł `draws`)
- `scripts/backup-instance.sh` - wykonuje ostrożny backup opsowy
- `scripts/restore-instance.sh` - wykonuje restore z archiwum backupu
- `scripts/smoke-test.sh` - uruchamia podstawowe testy dostępności stacka
- `scripts/check-stack-health.sh` - monitor zdrowia kontenerów (niezdrowe/restarty) i URL-i; alert przez `STACK_HEALTH_ALERT_URL`
- `scripts/backup-cron.sh` - nocny backup aplikacyjny (usługa `backup-nightly`, 02:30 CET) z retencją
- `scripts/run-restore-drill.sh` - uruchamia jednorazowy restore drill w izolowanym scratch Supabase

## Zgodność zmian z 20 grudnia 2026

Zaplanuj pełne wydanie. W jednym oknie zmiany uwzględnij migracje, PostgREST, funkcje Edge, API, skrypty harmonogramów, nginx i WWW. Starsze klienty nie obsługują wymaganej polityki sesji ani nowych sygnałów Realtime. Wycofanie samego WWW może pozbawić użytkownika możliwości potwierdzenia wieku lub skonfigurowania MFA.

Przed wydaniem:

1. Sprawdź kopię bezpieczeństwa, dostęp do konta `super_admin` i działanie obu operacji TOTP w GoTrue (`GOTRUE_MFA_TOTP_ENROLL_ENABLED`, `GOTRUE_MFA_TOTP_VERIFY_ENABLED`). Po aktualizacji każdy użytkownik bez zapisanego oświadczenia 18+ musi je złożyć przy logowaniu, również po OAuth. Nie uzupełniaj oświadczeń za użytkowników.
2. Przed budową WWW ustaw `VITE_PUBLIC_ADMINISTRATOR` (zatwierdzona nazwa, adres, e-mail i właściwe numery rejestrowe) oraz `VITE_PUBLIC_COOKIE_DETAILS` (nazwy plików dostawców, cele, kategorie i czas życia). W `deploy/.env` ujmij tekst ze spacjami w pojedyncze cudzysłowy i zapisz każdą wartość w jednym wierszu. Plik czytają zarówno Compose, jak i skrypty Bash. Obie wartości trafiają do publicznych plików JS. Nie używaj prywatnych ustawień rozliczeń. Zmiana wymaga ponownego zbudowania WWW.
3. Zweryfikuj regulamin, politykę prywatności, informacje w stopce i na stronie kontaktowej oraz odnośnik do pomocy przy uzależnieniach. Sprawdź wykluczenia kategorii hazardowych u dostawcy reklam. Po scaleniu duplikatów sprawdź konfigurację przed ponownym włączeniem emisji. Starsza zgoda ogólna wymaga nowego wyboru celów przetwarzania.
4. Sprawdź `APP_BASE_URL` oraz dostarczanie wiadomości z `email_outbox`. Stare linki do potwierdzenia newslettera wygasną. Dla reklam i analityki sprawdź w przeglądarce brak żądań przed zgodą oraz skutki jej wycofania.

Po migracji, odtworzeniu bazy lub zmianie klastra sprawdź przed otwarciem ruchu, czy rola `authenticator` ma `pgrst.db_pre_request=public.enforce_session_policy` i czy PostgREST wczytał konfigurację. Zwykły `pg_dump` bazy pomija ustawienia roli. Na koncie testowym sprawdź odmowę odczytu profilu przed potwierdzeniem wieku oraz w sesji AAL1 przy wymaganym MFA. Po potwierdzeniu wieku i przejściu do AAL2 sprawdź REST, Storage i odświeżanie powiadomień przez Realtime. Jeśli test odmowy nie przejdzie, wstrzymaj otwarcie ruchu.

W CMS przydziel `settings.manage` wraz z `settings.read` tylko osobom uprawnionym do zmian treści i moderacji. Samo `settings.read` daje wgląd także w prywatne zgłoszenia. Przy eksporcie anonimowych zgłoszeń potwierdź tożsamość wnioskodawcy odrębnie.

Harmonogramy losowań, kopii i kursów korzystają z `scripts/lib/worker-token.py` i `get_scheduler_actor`. Wymagają Pythona 3, zgodnego czasu, wspólnej konfiguracji podpisu JWT i aktywnego superadministratora do audytu. Poświadczenie obejmuje jedną metodę i ścieżkę lub akcję `sync_fx_rates`, maksymalnie przez 300 sekund. Przy odmowie sprawdź wersje skryptów i API, zegary, uprawnienia aktora oraz stan zadań. Nie wyłączaj wymuszenia MFA. Raportowanie próbnego odtworzenia ma osobne poświadczenie.

W AI sprawdź ceny wejścia i wyjścia w tej samej walucie oraz kurs do PLN na dzień wywołania. Twardy limit w PLN ma pierwszeństwo przed limitem w walucie dostawcy. Miesiąc rozliczeniowy wyznacza `Europe/Warsaw`. Przy rozbieżności między wykresem a dostępnym limitem sprawdź także rezerwacje w `ai_attempts`. Próby bez rozliczenia (`outcome IS NULL`) lub z wynikiem `usage_unknown` obciążają dostępny budżet do końca miesiąca. Dla trwających wywołań obowiązuje co najmniej dwuminutowa rezerwacja, także na przełomie miesięcy. Przed kolejnym płatnym żądaniem porównaj ewidencję z rozliczeniem dostawcy.

## Backupy nocne

Usługa `backup-nightly` tworzy codziennie o 02:30 CET backup aplikacyjny przez `POST /api/backups/create` i usuwa kopie starsze niż `BACKUP_RETENTION_DAYS` (domyślnie 14). Archiwa lądują w `volumes/backups/artifacts/` (zaszyfrowane AES-256-CBC kluczem `BACKUP_ENCRYPTION_KEY`, z `checksums.json` + `signature.json` HMAC-SHA256).

Retencja lokalna obejmuje wyłącznie kopie z `source_kind=scheduled`, zgodną nazwą i prawidłowymi metadanymi. Zachowuje trzy najnowsze kwalifikujące się kopie każdego profilu oraz kopie domyślne. Przed usunięciem domyślnej kopii wybierz inną jako domyślną. Starsze archiwa bez oznaczenia pochodzenia wymagają osobnego przeglądu. Uwzględnij je przy planowaniu miejsca na dysku.

`BACKUP_RESTORE_PROFILE=runtime_live_v1` jest domyślnym profilem nocnego backupu i pozostaje nim po wdrożeniu restore drillu. `scratch_full_v1` tworzy odrębny artefakt przeznaczony wyłącznie do odtworzenia PostgreSQL w izolowanym drillu.

Zmienne: `BACKUP_NIGHTLY_HOUR`, `BACKUP_NIGHTLY_MINUTE`, `BACKUP_CRON_TZ`, `BACKUP_RETENTION_DAYS`, `BACKUP_CRON_ONCE=true` (jednorazowy przebieg do testów), `BACKUP_INTERVAL_SECONDS` (tryb interwałowy), `BACKUP_RESTORE_PROFILE`.

### Miesięczny restore drill

Przed kontrolowanym drillem zastosuj wszystkie migracje przez `./deploy/scripts/apply-migrations.sh`. Nie uruchamiaj ręcznego `psql` ani restore wobec produkcyjnej bazy.

Wrapper tworzy trzy izolowane usługi: `restore-drill-db`, fetcher i runner. Fetcher jest jedynym komponentem scratch z zewnętrznym egress i używa go do S3 oraz ma klucze kryptograficzne. Compose nie egzekwuje allowlisty domen docelowych. Po weryfikacji podpisu, checksums i manifestu fetcher zapisuje `database.dump` do tmpfs. `postgres` jest wyłącznie bootstrapową bazą control. Readiness wymaga trzech ról inicjalizacyjnych (Auth, Storage i Functions), bazy `_supabase`, schematu `_realtime` oraz superusera `supabase_admin`; nie czeka na rolę Realtime. Runner jako `supabase_admin` tworzy wyłącznie w efemerycznym scratch control PostgreSQL statyczną rolę `supabase_realtime_admin` o ograniczonych atrybutach i członkostwo bez `ADMIN OPTION` dla `postgres`, a następnie najpierw tworzy jednokrotnie pustą `predikta_restore_drill` z `template0`. Runner tworzy prywatne pliki TOC w `/tmp` na osobnym tmpfs 16 MiB, `0700`, należącym do użytkownika workera. Restore wykonuje pre-data z listą, która komentuje wyłącznie ACL `graphql_public.graphql`; bootstrap kompatybilności `pg_graphql` uruchamia się potem, następnie osobny restore listy przywraca dokładnie ten jeden ACL, a dopiero później uruchamiane są data i post-data. Jest to konieczne, ponieważ wpis ACL znajduje się w pre-data, a target po inicjalizacji obrazu nie zawiera wrappera. Bootstrap tworzy i dołącza wyłącznie zgodny wrapper jako member `pg_graphql`; ACL wrappera GraphQL pochodzi z dumpa. Ponieważ target jest zawsze nowy, `--clean` i `--if-exists` nie są używane: cleanup dotyczy całego scratch tmpfs po drillu, a istniejący target zatrzymuje przygotowanie. Ta pojedyncza rola jest potrzebna zapisanym ACL dumpa, ponieważ drill nie uruchamia ani nie testuje usługi Realtime. Runner nie używa sekretów ani ról produkcyjnych i zachowuje `--no-owner`; nie wykonuje `roles.sql`. Scratch DB nie publikuje portów, nie montuje danych produkcyjnych i ma wyłączone uruchamianie zadań `pg_cron`. `cron.database_name` wskazuje target, a klastrowe GUC `app.settings.jwt_secret` i `app.settings.jwt_exp` zapewniają targetowi ustawienia sesyjne bez przekazania `JWT_SECRET` runnerowi. Drill weryfikuje wyłącznie PostgreSQL, nie jest testem usług.

Po fazach restore dedykowany bootstrap normalizuje po restore wyłącznie minimalne, bezpośrednie i nieprzenoszalne `USAGE` dla schematów `auth` i `storage` oraz DML dla `auth.users`, `storage.buckets` i `storage.objects`. Właścicielem tych trzech relacji pozostaje `supabase_admin`: kontrakt TOC potwierdza oczekiwanego właściciela, a proces nie odtwarza ownera źródłowego ani nie wykonuje `ALTER OWNER`. Verifier odrzuca `PUBLIC`, `anon`, `authenticated`, `service_role`, prawa z opcją dalszego nadania, ACL kolumnowe oraz każdy bezpośredni lub przechodni membership łączący role aplikacyjne z rolami technicznymi w obu kierunkach.

Drill jest domyślnie wyłączony. Ustaw `RESTORE_DRILL_ENABLED=true` i `RESTORE_DRILL_ONCE=true` tylko podczas kontrolowanego przebiegu. `RESTORE_DRILL_PAYLOAD_TMPFS_BYTES=2147483648` ogranicza tmpfs payloadu, `RESTORE_DRILL_POSTGRES_TMPFS_BYTES=8589934592` ogranicza tmpfs PGDATA, a `RESTORE_DRILL_TIMEOUT_SECONDS=3600` ogranicza czas całego drillu. Wrapper wymaga dodatnich liczb całkowitych i przed probe Docker sprawdza `MemAvailable` hosta dla sumy obu limitów tmpfs.

Domyślny harmonogram to pierwszy dzień miesiąca o 04:30 w `Europe/Warsaw`; zmienne `RESTORE_DRILL_DAY`, `RESTORE_DRILL_HOUR`, `RESTORE_DRILL_MINUTE` i `RESTORE_DRILL_CRON_TZ` pozwalają go zmienić. Monitoring uznaje drill za nieświeży po `RESTORE_DRILL_MAX_AGE_SECONDS` (domyślnie 35 dni).

Przed włączeniem zapewnij pamięć dla tmpfs PGDATA i payloadu oraz miejsce na katalog roboczy fetchera. Operator musi wcześniej utworzyć `RESTORE_DRILL_WORK_ROOT` jako dedykowany, istniejący katalog bez symlinków, należący do użytkownika uruchamiającego wrapper i niezapisywalny przez grupę ani innych; wrapper nigdy nie zmienia jego właściciela ani trybu, tylko prywatny podkatalog instancji. Wrapper wymaga co najmniej dwukrotności rozmiaru maksymalnego zaszyfrowanego archiwum, maksymalnego rozpakowanego payloadu oraz `RESTORE_DRILL_WORK_RESERVE_BYTES`. Produkcyjna baza pozostaje nienaruszona.

Wrapper zapisuje audit `started` po statycznym preflightcie, walidacji renderowanej konfiguracji i instalacji trapów, ale przed uruchomieniem scratch DB oraz pierwszym SQL. Utrzymuje prywatny marker outboxa `pending-audit-<run-id>.json` w trwałym `${DATA_ROOT}/restore-drill-state/<instance>/`; katalogi stanu należą do bieżącego użytkownika i mają tryb `0700`, a marker i zredagowana diagnostyka `restore-diagnostic` mają tryb `0600` oraz są zapisywane atomowo z fsync pliku i katalogu. Wrapper przechodzi deskryptorowo od `/` do kanonicznego `DATA_ROOT`: każdy przodek musi być katalogiem bez symlinków należącym do roota albo operatora. Zapis przez grupę lub innych jest dozwolony wyłącznie dla katalogu rootowego z bitem sticky, takiego jak `/tmp`; sam `DATA_ROOT` zawsze należy do operatora, ma `rwx` dla właściciela i nie może być zapisywalny przez grupę ani innych. Katalog `${DATA_ROOT}/backup-health/restore-drill-outbox/<instance>` jest wyłącznie legacy guardem: wrapper otwiera go deskryptorowo od już zweryfikowanego `DATA_ROOT`; nieistniejący lub pusty jest akceptowany, a symlink, obiekt niebędący katalogiem albo dowolny wpis blokuje nowy run i recovery bez odczytu, migracji lub usuwania. `backup-health` pozostaje wyłącznie agregatem monitoringu. Stan prywatny nie jest montowany do scratch, więc restart hosta lub czyszczenie `/tmp` nie może utracić markera. Marker zawiera wyłącznie stan lifecycle audytu, bez tokenów, kluczy, haseł, bucketów ani ścieżek. Finalizer usuwa bezsekretowy plik statycznego renderowania Compose oraz wolumen probe bez identyfikatora runu, a następnie wymaga globalnego braku zasobów instancji. Gdy którykolwiek zasób pozostanie, cleanup ma status `failed`, marker outboxa zostaje zachowany, a audyt terminalny nie jest wysyłany. Marker jest usuwany wyłącznie po potwierdzonym raporcie terminalnym i zerowych zasobach runu.

Przed renderowaniem Compose wrapper weryfikuje wersjonowany manifest bundle: każdy plik wykonywany przez wrapper lub montowany do scratch jest zwykłym plikiem z jednym linkiem, należącym do roota, bez zapisu grupy i innych, poniżej limitu rozmiaru oraz o oczekiwanym SHA-256. Weryfikacja przechodzi deskryptorowo przez katalogi nadrzędne bez symlinków. Rendered Compose jest następnie porównywany fail-closed z pełną allowlistą usług, sieci, mountów, limitów i opcji bezpieczeństwa; dodatkowy port, mount, capability, urządzenie, namespace hosta lub pole konfiguracji zatrzymuje run. Fetcher i runner dostają wyłącznie pojedyncze pliki readonly, nigdy cały katalog `scripts`.

Przed utworzeniem zasobów wrapper rozpoznaje lokalne ID (`sha256`) skonfigurowanego obrazu API i stałego obrazu Supabase Postgres. Scratch Compose używa wyłącznie tych ID w danym runie, bez tagów źródłowych i bez `build`, a wrapper kontroluje ID uruchomionego kontenera PostgreSQL.

Najpierw utwórz backup scratch. Przy skonfigurowanym S3 oczekuj obiektu z prefiksem `scratch-full_`:

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm \
  -e BACKUP_CRON_ONCE=true \
  -e BACKUP_RESTORE_PROFILE=scratch_full_v1 \
  backup-nightly
```

Następnie wykonaj kontrolowany drill wyłącznie przez wrapper:

```bash
RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true \
  ./deploy/scripts/run-restore-drill.sh --confirm-scratch
```

Sukces wrappera wymaga wpisów `drill_last_result=success`, `drill_cleanup_last_result=success` i `drill_audit_last_result=success` w stanie health oraz braku kontenerów, wolumenów, sieci, tmpfs, katalogów roboczych, plaintextów i markera outboxa z run ID. Operator osobno akceptuje zdrowie produkcyjnego stacka po wrapperze:

```bash
./deploy/scripts/check-stack-health.sh
docker compose --env-file deploy/.env -f deploy/compose.yaml ps
```

Wrapper nie gwarantuje zdrowia produkcyjnego Compose. Drill weryfikuje wyłącznie PostgreSQL. Raport zawiera `services_tested=false`, `storage_files_restored=false` i `vault_decryption_tested=false`; nie testuje usług Auth, REST, Storage ani Realtime i nie testuje odszyfrowania Vault.

`COMPOSE_PROJECT_NAME`, `RESTORE_DRILL_ENABLED` i `RESTORE_DRILL_ONCE` przekazane jawnie w środowisku mają pierwszeństwo przed `deploy/.env`, tak jak w Docker Compose. Wrapper wymaga wartości `true` dla obu flag. Po awarii hosta lub `SIGKILL` sprawdź, że nie trwa aktywny drill, a potem uruchom recovery:

```bash
./deploy/scripts/run-restore-drill.sh --recover-scratch
```

Polecenie usuwa tylko zweryfikowane zasoby scratch oznaczone etykietami bieżącego `COMPOSE_PROJECT_NAME`, pliki środowiska oraz osierocone katalogi `run-<id>` z prywatnego katalogu `0700`. Następnie weryfikuje i rekoncyliuje markery outboxa: idempotentnie domyka audit `started`, wysyła bezpiecznie zapisany terminalny status albo `failed`, a marker usuwa tylko po potwierdzeniu API. Przy niedostępnym API lub konflikcie przejścia marker pozostaje, a recovery kończy się błędem. Nie dotyka nieoznaczonych zasobów Docker ani innych ścieżek hosta.

### Off-site na S3 (opcjonalnie)

Po lokalnym backupie usługa synchronizuje archiwa do S3-compatible storage (np. Contabo Object Storage) przez `deploy/scripts/s3-backup-sync.mjs` (standalone SigV4, bez zależności). Archiwa są już zaszyfrowane AES-256-CBC lokalnie — do S3 trafiają wyłącznie zaszyfrowane pliki.

Zmienne w `deploy/.env`:

- `S3_BACKUP_ENDPOINT` (np. `https://eu2.contabostorage.com`),
- `S3_BACKUP_BUCKET`,
- `S3_BACKUP_ACCESS_KEY` / `S3_BACKUP_SECRET_KEY`,
- `S3_BACKUP_RETENTION_DAYS` (domyślnie 30 — retencja off-site może być dłuższa niż lokalna),
- opcjonalnie `S3_BACKUP_REGION` (domyślnie `us-east-1`).

Test synchronizacji:

```bash
docker compose --env-file .env run --rm -e BACKUP_CRON_ONCE=true backup-nightly
```

Weryfikacja backupu (deszyfracja + checksumy):

```bash
tar -tzf <archive>  # nie zadziała bez deszyfracji — archiwum jest zaszyfrowane
# Deszyfracja: magic "Salted__" (8B) + salt (8B), PBKDF2-SHA256 200k iteracji
# (48B: key 32B + iv 16B), AES-256-CBC — patrz server/backups/service.ts.
```

Nigdy nie commituj kluczy S3, `BACKUP_ENCRYPTION_KEY` ani odszyfrowanych artefaktów. Backupy lokalne i off-site pozostają zaszyfrowane.

## Monitoring zdrowia stacka

`check-stack-health.sh` wykrywa: niezdrowe/zatrzymane kontenery, nowe restarty od poprzedniego sprawdzenia (crash-loopy) i niedostępne URL-e. Stan trzyma w `volumes/logs/stack-health.state`, log w `volumes/logs/stack-health.log`.

Uruchamianie z hosta (systemd timer co 5 minut):

```bash
cat > /etc/systemd/system/predikta-stack-health.service <<'EOF'
[Unit]
Description=Predikta stack health check
After=docker.service
[Service]
Type=oneshot
ExecStart=/opt/predikta/deploy/scripts/check-stack-health.sh
EOF
cat > /etc/systemd/system/predikta-stack-health.timer <<'EOF'
[Unit]
Description=Predikta stack health check (co 5 minut)
[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload && systemctl enable --now predikta-stack-health.timer
```

Alert (opcjonalnie): ustaw w `deploy/.env` `STACK_HEALTH_ALERT_URL` — URL webhooka przyjmującego POST JSON (ntfy.sh, gotify, Slack). Konfigurowalne: `STACK_HEALTH_RESTART_DELTA_THRESHOLD` (domyślnie 2) i `STACK_HEALTH_REALERT_SECONDS` (domyślnie 1800).

Uwaga: `DATA_ROOT` z `deploy/.env` bywa względne ("./volumes") — skrypt rozwiązuje je względem katalogu `deploy/`, a nie CWD.

## Połączenia DB wewnątrz stacka

Db (`supabase/postgres`) wystawia TLS z self-signed certem (snakeoil). Klienci Node (`pg` w storage-api i backupach admincore-api) **odrzucają** self-signed certy, więc ich DSN-y używają `sslmode=no-verify` — szyfrowanie zostaje, weryfikacja certyfikatu jest wyłączona. Ryzyko MITM ograniczone do wewnętrznej sieci Docker (db nie jest publikowany poza host). Gotrue/PostgREST pozostają przy `sslmode=require` — ich sterowniki nie weryfikują certyfikatów, więc zachowują się jak no-verify. Docelowo: własny CA + `verify-full`.

## Uwaga o URL-ach lokalnych

Nie używaj `localhost` jako `VITE_SUPABASE_URL`, jeśli API ma wykonywać bootstrap/backup/migration wewnątrz Dockera. Domyślna konfiguracja używa `*.localhost`, które działa z przeglądarki i przez `extra_hosts` w kontenerze API.
