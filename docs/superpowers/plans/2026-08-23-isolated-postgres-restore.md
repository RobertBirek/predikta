# Isolated PostgreSQL Restore Drill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dodać profil `scratch_full_v1`, który odtwarza podpisany custom dump do całkowicie izolowanej bazy `postgres` i weryfikuje niezmienniki PostgreSQL Predikty.

**Architecture:** Producer tworzy `database.dump` przez `pg_dump -Fc`, zachowując schemat i ACL oraz pomijając dane tabel operacyjnych. Osobny fetcher weryfikuje backup i przekazuje dump przez ograniczony tmpfs do runnera bez egressu i sekretów produkcyjnych. Runner używa `pg_restore` wobec świeżego scratch `postgres`; hostowy wrapper audytuje start, usuwa cały scratch projekt i zapisuje wynik terminalny dopiero po cleanupie.

**Tech Stack:** Node.js 22, TypeScript, Bash, Docker Compose, Supabase PostgreSQL 15, `pg_dump`, `pg_restore`, Vitest.

---

## Struktura plików

- `server/backups/constants.ts` — nazwa profilu, pliku dumpu i listy tabel bez danych.
- `server/backups/types.ts` — jawny kontrakt manifestu dla obu profili.
- `server/backups/service.ts` — tworzenie custom dumpu oraz profilu `scratch_full_v1`.
- `server/backups/router.ts` — wybór profilu z autoryzowanego requestu create.
- `deploy/scripts/backup-cron.sh` — operatorowy override profilu bez zmiany domyślnego nightly backupu.
- `deploy/scripts/restore-drill-fetcher.sh` — download, crypto i integralność bez dostępu do DB.
- `deploy/scripts/restore-drill-runner.sh` — guard instancji, `pg_restore` i walidacja DB bez egressu.
- `deploy/scripts/lib/restore-drill-guards.sh` — walidacja profilu, markerów i payloadu.
- `deploy/scripts/lib/restore-drill-verify.sql` — deterministyczne testy PostgreSQL.
- `deploy/compose.restore-drill.yaml` — DB, fetcher, runner, prywatne sieci i tmpfs.
- `deploy/scripts/run-restore-drill.sh` — lifecycle, preflight, audit i cleanup.
- `server/backups/service.ts`, `router.ts`, `auth.ts` — audit `started`, `succeeded`, `failed` związany z `run_id`.
- `src/test/backupRestoreDrill.test.ts` — kontrakt audytu.
- `src/test/backupOpsScripts.test.ts` — kontrakty skryptów i Compose.
- `src/test/server/backupsRouter.test.ts` — autoryzacja endpointu audit.
- `deploy/README.md` — komendy operatora i granice drillu.

### Task 1: Profil backupu `scratch_full_v1`

**Files:**

- Modify: `server/backups/constants.ts`
- Modify: `server/backups/types.ts`
- Modify: `server/backups/service.ts`
- Modify: `server/backups/router.ts`
- Modify: `deploy/scripts/backup-cron.sh`
- Test: `src/test/server/backupsRouter.test.ts`
- Test: `src/test/backupOpsScripts.test.ts`
- Test: `src/test/server/backupArchiveCrypto.test.ts`

- [ ] **Step 1: Napisz test kontraktu profilu**

Dodaj test oczekujący, że request create z `restore_profile: "scratch_full_v1"` przekazuje profil do serwisu, a brak pola nadal używa `runtime_live_v1`:

```ts
expect(createBackup).toHaveBeenCalledWith(
  expect.objectContaining({ restoreProfile: "scratch_full_v1" }),
  expect.anything(),
);
```

Dodaj test komendy custom dumpu:

```ts
expect(runCommand).toHaveBeenCalledWith({
  command: "pg_dump",
  args: expect.arrayContaining([
    "--format=custom",
    "--no-owner",
    "--exclude-table-data=public.audit_logs",
    expect.stringMatching(/^--file=.*database\.dump$/),
  ]),
});
expect(runCommand).not.toHaveBeenCalledWith(
  expect.objectContaining({ args: expect.arrayContaining(["--no-privileges"]) }),
);
```

- [ ] **Step 2: Potwierdź RED**

Run: `npm run test -- src/test/server/backupsRouter.test.ts src/test/server/backupArchiveCrypto.test.ts src/test/backupOpsScripts.test.ts`  
Expected: FAIL, ponieważ profil i `database.dump` nie istnieją.

- [ ] **Step 3: Dodaj stałe i typy**

Dodaj:

```ts
export const SCRATCH_FULL_RESTORE_PROFILE = "scratch_full_v1";
export const DATABASE_DUMP_FILE = "database.dump";
export type BackupRestoreProfile = typeof LIVE_RESTORE_PROFILE | typeof SCRATCH_FULL_RESTORE_PROFILE;
```

Rozszerz manifest o:

```ts
restore_profile: BackupRestoreProfile;
database_dump?: {
  file: "database.dump";
  format: "custom";
  preserves_acl: true;
  restores_owner: false;
};
excluded_table_data?: string[];
```

- [ ] **Step 4: Zaimplementuj custom dump**

Dla `scratch_full_v1` uruchom jedną komendę:

```ts
await runCommand({
  command: "pg_dump",
  args: [
    "--format=custom",
    "--no-owner",
    ...LIVE_RESTORE_EXCLUDED_TABLES.map((table) => `--exclude-table-data=${table}`),
    `--dbname=${dsn}`,
    `--file=${resolve(payloadDir, DATABASE_DUMP_FILE)}`,
  ],
});
```

Manifest profilu musi mieć `live_restore_safe: false`, `restore_profile: "scratch_full_v1"`, `database_dump` oraz `database.dump` w `required_files` i `checksums.json`. Nie generuj `schema.sql` ani `data.sql` dla tego profilu. Zachowaj `roles.sql` jako podpisany placeholder, którego restore nigdy nie wykona.

- [ ] **Step 5: Dodaj bezpieczny wybór profilu**

W routerze akceptuj wyłącznie:

```ts
const restoreProfile = body.restore_profile === "scratch_full_v1" ? "scratch_full_v1" : "runtime_live_v1";
```

W `backup-cron.sh` dodaj `BACKUP_RESTORE_PROFILE`, domyślnie `runtime_live_v1`, i umieść `restore_profile` w JSON requestu. Dla profilu scratch etykieta i klucz backupu muszą zaczynać się od `scratch-full_`, aby S3 mógł filtrować obiekty bez odszyfrowania manifestu.

- [ ] **Step 6: Potwierdź GREEN**

Run: `npm run test -- src/test/server/backupsRouter.test.ts src/test/server/backupArchiveCrypto.test.ts src/test/backupOpsScripts.test.ts`  
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add server/backups/constants.ts server/backups/types.ts server/backups/service.ts server/backups/router.ts deploy/scripts/backup-cron.sh src/test/server/backupsRouter.test.ts src/test/server/backupArchiveCrypto.test.ts src/test/backupOpsScripts.test.ts
```

### Task 2: Fetcher bez dostępu do DB

**Files:**

- Create: `deploy/scripts/restore-drill-fetcher.sh`
- Modify: `deploy/scripts/lib/restore-drill-guards.sh`
- Modify: `deploy/scripts/s3-backup-sync.mjs`
- Modify: `deploy/compose.restore-drill.yaml`
- Test: `src/test/backupOpsScripts.test.ts`
- Test: `src/test/s3BackupSync.test.ts`

- [ ] **Step 1: Napisz test separacji fetchera**

```ts
expect(fetcher).toContain("S3_BACKUP_SECRET_KEY:");
expect(fetcher).toContain("BACKUP_ENCRYPTION_KEY:");
expect(fetcher).not.toContain("POSTGRES_HOST:");
expect(fetcher).not.toContain("POSTGRES_PASSWORD:");
expect(fetcher).toContain("restore-drill-fetch:");
expect(fetcher).not.toContain("restore-drill-scratch:");
```

Dodaj test `--prefix scratch-full_` w `s3-backup-sync.mjs`, który wybiera najnowszy obiekt wyłącznie z tego prefiksu.

- [ ] **Step 2: Potwierdź RED**

Run: `npm run test -- src/test/backupOpsScripts.test.ts src/test/s3BackupSync.test.ts`  
Expected: FAIL, ponieważ fetcher i filtr prefiksu nie istnieją.

- [ ] **Step 3: Dodaj walidację profilu fetchera**

Fetcher wykonuje kolejno:

```bash
archive_key="$(node "$SCRIPT_DIR/s3-backup-sync.mjs" --latest-key --prefix scratch-full_)"
node "$SCRIPT_DIR/s3-backup-sync.mjs" --download "$archive_key" --out "$encrypted_archive" --max-bytes "$RESTORE_DRILL_MAX_ARCHIVE_BYTES"
BACKUP_ENCRYPTION_KEY="$BACKUP_DECRYPTION_KEY" node /app/backup-archive-crypto.js decrypt "$encrypted_archive" "$archive"
restore_drill_validate_archive "$archive" "$RESTORE_DRILL_MAX_DECOMPRESSED_BYTES" "$RESTORE_DRILL_MAX_ARCHIVE_FILES"
```

Po bezpiecznej ekstrakcji wymaga `database.dump`, `manifest.json`, `checksums.json`, `signature.json`, `roles.sql` i historii migracji. Walidator wymaga `restore_profile=scratch_full_v1`, `live_restore_safe=false`, `database_dump.format=custom`, kompletnego HMAC/checksums i zgodnego run ID.

Fetcher zapisuje do tmpfs:

```json
{
  "run_id": "<32 hex>",
  "profile": "scratch_full_v1",
  "dump_file": "database.dump",
  "dump_sha256": "<64 hex>",
  "archive_key_hash": "<64 hex>"
}
```

Marker ma tryb `0400`; nie zawiera klucza S3 ani nazwy bucketu.

- [ ] **Step 4: Rozdziel sieci i tmpfs w Compose**

Fetcher otrzymuje wyłącznie sieć `restore-drill-fetch`. DB i runner otrzymują wyłącznie `restore-drill-scratch`, oznaczoną `internal: true`. Wspólny payload to named volume tmpfs z limitem i labelami runu:

```yaml
restore-drill-payload:
  driver: local
  driver_opts:
    type: tmpfs
    device: tmpfs
    o: size=${RESTORE_DRILL_PAYLOAD_TMPFS_BYTES:-2147483648},mode=0700,uid=${RESTORE_DRILL_WORKER_UID:-1000},gid=${RESTORE_DRILL_WORKER_GID:-1000},noswap
```

- [ ] **Step 5: Potwierdź GREEN**

Run: `bash -n deploy/scripts/restore-drill-fetcher.sh && npm run test -- src/test/backupOpsScripts.test.ts src/test/s3BackupSync.test.ts`  
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add deploy/scripts/restore-drill-fetcher.sh deploy/scripts/lib/restore-drill-guards.sh deploy/scripts/s3-backup-sync.mjs deploy/compose.restore-drill.yaml src/test/backupOpsScripts.test.ts src/test/s3BackupSync.test.ts
```

### Task 3: Runner `pg_restore` do izolowanego `postgres`

**Files:**

- Create: `deploy/scripts/restore-drill-runner.sh`
- Modify: `deploy/scripts/lib/restore-drill-guards.sh`
- Modify: `deploy/compose.restore-drill.yaml`
- Modify: `deploy/scripts/run-restore-drill.sh`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test guardów runnera**

```ts
expect(runner).toContain('RESTORE_DRILL_DATABASE="postgres"');
expect(runner).toContain('RESTORE_DRILL_HOST="restore-drill-db"');
expect(runner).toContain("SHOW predikta.restore_drill_run_id");
expect(runner).toContain("pg_restore");
expect(runner).not.toContain("DROP DATABASE");
expect(runner).not.toContain("roles.sql");
expect(runner).not.toContain("S3_BACKUP_SECRET_KEY");
```

Test Compose musi potwierdzić: brak egressu runnera, brak portów DB, brak produkcyjnych mountów oraz `cron.launch_active_jobs=off`.

- [ ] **Step 2: Potwierdź RED**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`  
Expected: FAIL, ponieważ runner nadal używa starego skryptu i dodatkowej bazy.

- [ ] **Step 3: Dodaj marker instancji**

Scratch Postgres uruchom z:

```yaml
command:
  - postgres
  - -c
  - predikta.restore_drill_run_id=${RESTORE_DRILL_RUN_ID:?}
  - -c
  - cron.database_name=postgres
  - -c
  - cron.launch_active_jobs=off
```

Wrapper po healthchecku weryfikuje image, labels, projekt, pojedynczy named volume `PGDATA`, brak portów, wyłącznie scratch network i wartość markera zwróconą przez DB.

- [ ] **Step 4: Zaimplementuj runner**

Runner sprawdza marker i hash dumpu z manifestu integralności, a następnie wykonuje:

```bash
PGPASSWORD="$POSTGRES_PASSWORD" pg_restore \
  --host restore-drill-db \
  --port "${POSTGRES_PORT:-5432}" \
  --username postgres \
  --dbname postgres \
  --clean \
  --if-exists \
  --exit-on-error \
  --no-owner \
  /payload/database.dump
```

Runner zapisuje do stdout wyłącznie `stage=restore result=success` albo zredagowany `stage=restore result=failed code=pg_restore_failed`.

- [ ] **Step 5: Potwierdź GREEN**

Run: `bash -n deploy/scripts/restore-drill-runner.sh && npm run test -- src/test/backupOpsScripts.test.ts`  
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add deploy/scripts/restore-drill-runner.sh deploy/scripts/lib/restore-drill-guards.sh deploy/compose.restore-drill.yaml deploy/scripts/run-restore-drill.sh src/test/backupOpsScripts.test.ts
```

### Task 4: Weryfikacja niezmienników PostgreSQL

**Files:**

- Create: `deploy/scripts/lib/restore-drill-verify.sql`
- Modify: `deploy/scripts/restore-drill-runner.sh`
- Modify: `server/backups/constants.ts`
- Modify: `server/backups/types.ts`
- Modify: `server/backups/service.ts`
- Test: `src/test/backupOpsScripts.test.ts`
- Test: `src/test/backupRestoreDrill.test.ts`

- [ ] **Step 1: Napisz test obowiązkowych kontroli**

```ts
expect(sql).toContain("trg_prevent_last_super_admin_loss");
expect(sql).toContain("trg_prevent_last_auth_provider_disabled");
expect(sql).toContain("has_table_privilege('authenticated', 'public.audit_logs', 'INSERT')");
expect(sql).toContain("public.profiles");
expect(sql).toContain("public.notifications");
expect(sql).toContain("public.user_draw_journal");
expect(sql).toContain("cron.launch_active_jobs");
```

- [ ] **Step 2: Potwierdź RED**

Run: `npm run test -- src/test/backupOpsScripts.test.ts src/test/backupRestoreDrill.test.ts`  
Expected: FAIL, ponieważ SQL verifier nie istnieje.

- [ ] **Step 3: Rozszerz podpisane liczniki**

Dla `scratch_full_v1` manifest wymaga liczników:

```ts
export const SCRATCH_FULL_RECORD_COUNT_TABLES = [
  "draw_results",
  "draw_result_tiers",
  "profiles",
  "draw_games",
  "notifications",
  "user_draw_journal",
] as const;
```

Nie licz tabel `auth` ani `storage` przez publiczny klient Supabase. Runner sprawdza ich obecność i spójność wewnętrznymi zapytaniami, bez eksportowania danych.

- [ ] **Step 4: Dodaj atomowy verifier SQL**

`restore-drill-verify.sql` działa z `ON_ERROR_STOP=1` i zgłasza stałe kody przez `RAISE EXCEPTION`, bez danych rekordów. Sprawdza:

```sql
do $$
begin
  if current_database() <> 'postgres' then raise exception 'wrong_database'; end if;
  if current_setting('predikta.restore_drill_run_id', true) <> :'run_id' then raise exception 'wrong_run_marker'; end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_prevent_last_super_admin_loss' and tgenabled <> 'D') then raise exception 'missing_last_super_admin_trigger'; end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_prevent_last_auth_provider_disabled' and tgenabled <> 'D') then raise exception 'missing_last_auth_provider_trigger'; end if;
  if has_table_privilege('authenticated', 'public.audit_logs', 'INSERT') then raise exception 'audit_insert_granted'; end if;
end
$$;
```

Dodaj jawne asercje RLS dla `profiles`, `notifications`, `user_draw_journal`, pustych sześciu tabel operacyjnych, wymaganych schematów, rozszerzeń, ustawień JWT, historii migracji i podpisanych liczników.

- [ ] **Step 5: Uruchom verifier po restore**

```bash
PGPASSWORD="$POSTGRES_PASSWORD" psql \
  -h restore-drill-db -U postgres -d postgres \
  -v ON_ERROR_STOP=1 -v run_id="$RESTORE_DRILL_RUN_ID" \
  -f /app/deploy/scripts/lib/restore-drill-verify.sql
```

stdout verifiera wycisz; runner emituje tylko stały kod etapu.

- [ ] **Step 6: Potwierdź GREEN**

Run: `npm run test -- src/test/backupOpsScripts.test.ts src/test/backupRestoreDrill.test.ts`  
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add deploy/scripts/lib/restore-drill-verify.sql deploy/scripts/restore-drill-runner.sh server/backups/constants.ts server/backups/types.ts server/backups/service.ts src/test/backupOpsScripts.test.ts src/test/backupRestoreDrill.test.ts
```

### Task 5: Audit po cleanupie i lifecycle

**Files:**

- Modify: `server/backups/auth.ts`
- Modify: `server/backups/router.ts`
- Modify: `server/backups/service.ts`
- Modify: `deploy/scripts/run-restore-drill.sh`
- Modify: `deploy/compose.yaml`
- Test: `src/test/backupRestoreDrill.test.ts`
- Test: `src/test/server/backupsRouter.test.ts`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test stanów audytu**

```ts
expect(auditInsert).toHaveBeenNthCalledWith(1, expect.objectContaining({ action: "backup.restore_drill_started" }));
expect(auditInsert).toHaveBeenLastCalledWith(
  expect.objectContaining({
    action: "backup.restore_drill_succeeded",
    details: expect.objectContaining({
      cleanup_result: "success",
      services_tested: false,
      storage_files_restored: false,
      vault_decryption_tested: false,
    }),
  }),
);
```

Dodaj test odrzucający terminalny `succeeded`, gdy `cleanup_result !== "success"` albo `run_id` nie ma 32 znaków hex.

- [ ] **Step 2: Potwierdź RED**

Run: `npm run test -- src/test/backupRestoreDrill.test.ts src/test/server/backupsRouter.test.ts src/test/backupOpsScripts.test.ts`  
Expected: FAIL, ponieważ audit nie zna `started`, `run_id` ani wyniku cleanupu.

- [ ] **Step 3: Rozszerz kontrakt audytu**

Endpoint przyjmuje:

```ts
type RestoreDrillReport = {
  status: "started" | "succeeded" | "failed";
  run_id: string;
  backup_id_hash: string | null;
  stage: "preflight" | "fetch" | "restore" | "verify" | "cleanup";
  duration_ms: number;
  cleanup_result: "pending" | "success" | "failed";
};
```

Backend zapisuje systemowego aktora `restore_drill_worker`, nie przyjmuje IP ani aktora z payloadu i nie zapisuje klucza S3.

- [ ] **Step 4: Przenieś raportowanie do wrappera**

Wrapper wywołuje endpoint wewnątrz istniejącego kontenera API. `started` powstaje po preflightcie, przed fetcherem. Po runnerze wrapper zawsze wykonuje cleanup i weryfikuje brak zasobów oznaczonych run ID. Dopiero wtedy wysyła `succeeded`; każdy inny przypadek wysyła `failed` z wynikiem cleanupu.

Usuń potrzebę dołączania `admincore-api` do stałej sieci audytowej i usuń tę sieć z `deploy/compose.yaml`, jeśli nie ma innych konsumentów.

- [ ] **Step 5: Test sygnałów i recovery**

Test wrappera musi potwierdzić, że `TERM`, timeout, błąd fetchera i błąd runnera prowadzą do cleanupu, a `--recover-scratch` usuwa tylko zasoby z prawidłowymi labelami instancji/run ID.

- [ ] **Step 6: Potwierdź GREEN**

Run: `npm run test -- src/test/backupRestoreDrill.test.ts src/test/server/backupsRouter.test.ts src/test/backupOpsScripts.test.ts`  
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add server/backups/auth.ts server/backups/router.ts server/backups/service.ts deploy/scripts/run-restore-drill.sh deploy/compose.yaml src/test/backupRestoreDrill.test.ts src/test/server/backupsRouter.test.ts src/test/backupOpsScripts.test.ts
```

### Task 6: Dokumentacja, audyt i kontrolowany drill

**Files:**

- Modify: `deploy/.env.example`
- Modify: `deploy/.env.template`
- Modify: `deploy/README.md`
- Modify: `docs/superpowers/specs/2026-08-23-isolated-postgres-restore-design.md`

- [ ] **Step 1: Dodaj konfigurację operatora**

Udokumentuj:

```text
BACKUP_RESTORE_PROFILE=runtime_live_v1
RESTORE_DRILL_PAYLOAD_TMPFS_BYTES=2147483648
RESTORE_DRILL_TIMEOUT_SECONDS=3600
```

Komenda utworzenia artefaktu scratch:

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm \
  -e BACKUP_CRON_ONCE=true \
  -e BACKUP_RESTORE_PROFILE=scratch_full_v1 \
  backup-nightly
```

Komenda drillu pozostaje:

```bash
RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true \
  ./deploy/scripts/run-restore-drill.sh --confirm-scratch
```

- [ ] **Step 2: Uruchom pełną weryfikację**

Run: `npm run typecheck && npm run lint && npm run test && npm run build`  
Expected: wszystkie polecenia kończą się kodem 0.

- [ ] **Step 3: Uruchom końcowy audyt bezpieczeństwa**

Audyt obejmuje diff od commitu `96297c0` i sprawdza guardy hosta/markera/mountów, brak egressu runnera/DB, brak sekretów produkcyjnych, audit po cleanupie oraz testy RLS/ACL.

- [ ] **Step 4: Utwórz świeży backup scratch**

Uruchom operatorową komendę z `BACKUP_RESTORE_PROFILE=scratch_full_v1`. Potwierdź upload S3 i wybór klucza z prefiksem `scratch-full_`.

- [ ] **Step 5: Wykonaj jeden kontrolowany drill**

Uruchom wrapper. Kryteria sukcesu:

```text
drill_last_result success
drill_cleanup_last_result success
drill_audit_last_result success
```

Sprawdź zero kontenerów, wolumenów, sieci, tmpfs i katalogów roboczych z run ID oraz zdrowie produkcyjnego Compose.

- [ ] **Step 6: Commit dokumentacji**

```bash
git add deploy/.env.example deploy/.env.template deploy/README.md docs/superpowers/specs/2026-08-23-isolated-postgres-restore-design.md
```
