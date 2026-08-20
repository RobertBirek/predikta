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

## Backupy nocne

Usługa `backup-nightly` tworzy codziennie o 02:30 CET pełny backup aplikacyjny przez `POST /api/backups/create` i usuwa kopie starsze niż `BACKUP_RETENTION_DAYS` (domyślnie 14). Archiwa lądują w `volumes/backups/artifacts/` (zaszyfrowane AES-256-CBC kluczem `BACKUP_ENCRYPTION_KEY`, z `checksums.json` + `signature.json` HMAC-SHA256).

Zmienne: `BACKUP_NIGHTLY_HOUR`, `BACKUP_NIGHTLY_MINUTE`, `BACKUP_CRON_TZ`, `BACKUP_RETENTION_DAYS`, `BACKUP_CRON_ONCE=true` (jednorazowy przebieg do testów), `BACKUP_INTERVAL_SECONDS` (tryb interwałowy).

### Miesięczny restore drill

Usługa `restore-drill-monthly` pobiera najnowszy zaszyfrowany backup off-site, weryfikuje jego podpis i checksumy, a następnie odtwarza go wyłącznie do prywatnej bazy scratch. Jest domyślnie wyłączona: ustaw `RESTORE_DRILL_ENABLED=true` dopiero po skonfigurowaniu backupu S3 i zweryfikowaniu połączenia z bazą.

Domyślny harmonogram to pierwszy dzień miesiąca o 04:30 w `Europe/Warsaw`; zmienne `RESTORE_DRILL_DAY`, `RESTORE_DRILL_HOUR`, `RESTORE_DRILL_MINUTE` i `RESTORE_DRILL_CRON_TZ` pozwalają go zmienić. Monitoring uznaje drill za nieświeży po `RESTORE_DRILL_MAX_AGE_SECONDS` (domyślnie 35 dni).

Przed włączeniem zapewnij na prywatnym wolumenie Postgresa co najmniej dwukrotności rozmiaru największego backupu: jedna kopia jest rozpakowywana do bazy scratch, a produkcyjna baza pozostaje nienaruszona. `RESTORE_DRILL_REPORT_TOKEN` jest generowany przez `generate-secrets.sh` i przekazywany wyłącznie do `admincore-api` oraz workera restore drillu.

Po błędzie odtworzenia SQL worker zapisuje zredagowaną diagnostykę w `${DATA_ROOT}/backup-health/backup-health.state.restore-diagnostic`. Zawiera etap oraz, gdy `psql` je poda, SQLSTATE, numer linii i bezpieczny rodzaj polecenia; treść błędu ma stałą wartość `redacted`.

Jednorazowy przebieg operatorski:

```bash
RESTORE_DRILL_ONCE=true docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm restore-drill-monthly
```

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

### Drill restore z S3 do scratch DB

Wykonuj okresowo, nigdy na bazie produkcyjnej bez zatwierdzonego planu. Procedura używa kopii pobranej z off-site, następnie odtwarza ją do tymczasowej bazy na tym samym, prywatnym Postgresie:

1. Pobierz konkretny obiekt z S3 (tryb `--download` nie zapisuje sekretów w repo):
   ```bash
   set -a && source deploy/.env && set +a
   node deploy/scripts/s3-backup-sync.mjs \
     --download "<backup-key>.tar.gz" \
     --out /tmp/predikta-backup.enc
   ```
2. Odszyfruj archiwum zgodnie z `deriveBackupEncryptionMaterial()` w `server/backups/service.ts` (AES-256-CBC, PBKDF2-SHA256, 200 000 iteracji, `BACKUP_ENCRYPTION_KEY`) i rozpakuj je do katalogu tymczasowego.
3. Zweryfikuj `signature.json` (HMAC-SHA256) oraz wszystkie wpisy `checksums.json` **przed** restore.
4. Utwórz scratch DB i odtwórz kolejno `schema.sql` oraz `data.sql` jako superuser. Nadal zweryfikuj obecność, podpis i checksum `roles.sql`, ale nie wykonuj go: role PostgreSQL są zasobami klastra. W świeżej bazie można pominąć nieszkodliwe błędy `DROP ...` oraz usunąć z wejścia `\\restrict` i `CREATE PUBLICATION supabase_realtime` (publication jest obiektem instancji, nie bazy).
5. Porównaj kluczowe liczniki z manifestem/źródłem, np. `draw_results`, `draw_result_tiers`, `profiles`, `draw_games`; sprawdź także obecność schematów `public`, `auth`, `storage` i `_realtime`.
6. **Usuń scratch DB i pliki odszyfrowane** po weryfikacji:
   ```bash
   docker compose --env-file deploy/.env -f deploy/compose.yaml exec -T db \
     psql -U postgres -d postgres -c "DROP DATABASE predikta_restore_drill;"
   rm -rf /tmp/predikta-backup.enc /tmp/predikta-backup.tar.gz /tmp/predikta-backup-extract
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
