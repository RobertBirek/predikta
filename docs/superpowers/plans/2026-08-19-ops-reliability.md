# Pakiet niezawodności operacyjnej Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wykrywać nieświeże backupy lokalne i off-site oraz wykonywać bezpieczny, audytowany restore drill najnowszej kopii S3 do bazy scratch.

**Architecture:** `backup-cron.sh` i miesięczny worker zapiszą atomowy, pozbawiony sekretów stan w `${DATA_ROOT}/logs/backup-health.state`. Hostowy `check-stack-health.sh` odczyta wyłącznie ten stan, egzekwuje progi wieku i użyje istniejącego webhooka alarmowego. Worker restore drillu będzie działać tylko po jawnym opt-in, użyje literalnej bazy `predikta_restore_drill`, zgłosi rezultat do chronionego endpointu backendowego i sprzątnie artefakty przez `trap`.

**Tech Stack:** Bash, Node.js ESM i SigV4, Docker Compose, Node HTTP API, Supabase service client, Vitest.

---

## Struktura plików

- Create: `deploy/scripts/lib/backup-health.sh` — atomowy zapis/odczyt stanu, progi wieku i bezpieczne wartości tekstowe.
- Create: `deploy/scripts/lib/restore-drill-guards.sh` — literalny guard scratch DB i dozwolone etapy błędów.
- Create: `deploy/scripts/restore-drill-cron.sh` — harmonogram, download S3, weryfikacja, restore scratch DB, raport i cleanup.
- Modify: `deploy/scripts/backup-cron.sh` — raportuje lokalny i off-site sukces/błąd do wspólnego stanu.
- Modify: `deploy/scripts/check-stack-health.sh` — alarmuje o nieświeżych backupach i drillach.
- Modify: `deploy/scripts/s3-backup-sync.mjs` — eksportuje wybór najnowszego archiwum i obsługuje `--latest-key`.
- Modify: `deploy/compose.yaml` — dodaje worker `restore-drill-monthly` i zapisywalny mount logów dla workerów.
- Modify: `Dockerfile.api` — instaluje `openssl` wymagany przez weryfikację zaszyfrowanego archiwum.
- Modify: `deploy/.env.example` i `deploy/README.md` — bezpieczne placeholdery, harmonogram i operacyjny runbook.
- Modify: `server/backups/service.ts` i `server/backups/router.ts` — walidowany raport restore drillu i trusted audit.
- Create: `src/test/backupOpsScripts.test.ts`, `src/test/s3BackupSync.test.ts`, `src/test/backupRestoreDrill.test.ts` — testy helperów oraz kontraktów bezpieczeństwa.

### Task 1: Wspólny, bezpieczny stan operacyjny

**Files:**

- Create: `deploy/scripts/lib/backup-health.sh`
- Create: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz testy helperów stanu i progu wieku**

```ts
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const helper = join(process.cwd(), "deploy/scripts/lib/backup-health.sh");

function bash(source: string): string {
  return execFileSync("bash", ["-ceu", source], { encoding: "utf8" }).trim();
}

describe("backup-health helpers", () => {
  it("zapisuje stan atomowo bez znaku nowej linii w wartości", () => {
    const dir = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const state = join(dir, "backup-health.state");
    bash(
      `source "${helper}"; backup_health_set "${state}" local_success_at "2026-08-19T02:30:00Z"; backup_health_set "${state}" last_error_stage "upload\nsecret"`,
    );
    expect(readFileSync(state, "utf8")).toContain("local_success_at 2026-08-19T02:30:00Z");
    expect(readFileSync(state, "utf8")).toContain("last_error_stage upload secret");
  });

  it("uznaje tylko przeterminowany timestamp za nieświeży", () => {
    expect(bash(`source "${helper}"; if backup_health_is_stale 100 80 30; then echo stale; else echo fresh; fi`)).toBe(
      "fresh",
    );
    expect(bash(`source "${helper}"; if backup_health_is_stale 100 80 10; then echo stale; else echo fresh; fi`)).toBe(
      "stale",
    );
  });
});
```

- [ ] **Step 2: Uruchom test i potwierdź porażkę**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`
Expected: FAIL, ponieważ `backup-health.sh` nie istnieje.

- [ ] **Step 3: Dodaj bibliotekę stanu**

```bash
#!/usr/bin/env bash

backup_health_safe_value() {
  printf '%s' "${1:-}" | tr '\r\n' ' ' | tr -cd '[:alnum:] .,:_/@+-'
}

backup_health_get() {
  local file="$1" key="$2"
  [ -f "$file" ] || return 0
  grep -E "^${key} " "$file" 2>/dev/null | tail -n 1 | cut -d' ' -f2-
}

backup_health_set() {
  local file="$1" key="$2" value tmp
  value="$(backup_health_safe_value "${3:-}")"
  mkdir -p "$(dirname "$file")"
  tmp="${file}.tmp.$$"
  { grep -vE "^${key} " "$file" 2>/dev/null || true; printf '%s %s\n' "$key" "$value"; } > "$tmp"
  mv "$tmp" "$file"
}

backup_health_is_stale() {
  local now="$1" last="$2" max_age="$3"
  [ -z "$last" ] || [ "$last" = "0" ] || [ $((now - last)) -gt "$max_age" ]
}
```

- [ ] **Step 4: Uruchom test i kontrolę składni**

Run: `bash -n deploy/scripts/lib/backup-health.sh && npm run test -- src/test/backupOpsScripts.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add deploy/scripts/lib/backup-health.sh src/test/backupOpsScripts.test.ts
git commit -m "feat(ops): add backup health state helpers"
```

### Task 2: Raportowanie wyniku backupu i alert wieku kopii

**Files:**

- Modify: `deploy/scripts/backup-cron.sh:1-140`
- Modify: `deploy/scripts/check-stack-health.sh:20-166`
- Modify: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Dodaj test kontraktu skryptów**

```ts
it("łączy backup i health check przez wspólny backup-health.state", () => {
  const backup = readFileSync("deploy/scripts/backup-cron.sh", "utf8");
  const health = readFileSync("deploy/scripts/check-stack-health.sh", "utf8");
  expect(backup).toContain("backup_health_set");
  expect(health).toContain("BACKUP_MAX_AGE_SECONDS");
  expect(health).toContain("BACKUP_OFFSITE_MAX_AGE_SECONDS");
  expect(health).toContain("RESTORE_DRILL_MAX_AGE_SECONDS");
});
```

- [ ] **Step 2: Uruchom test i potwierdź porażkę**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`
Expected: FAIL na brakujących fragmentach kontraktu.

- [ ] **Step 3: Zmień `backup-cron.sh`**

Dodaj po wyznaczeniu `RETENTION_DAYS`:

```bash
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/backup-health.sh
source "${SCRIPT_DIR}/lib/backup-health.sh"
BACKUP_HEALTH_STATE="${BACKUP_HEALTH_STATE:-/app/ops-logs/backup-health.state}"

record_backup_result() {
  local stage="$1" result="$2" detail="${3:-}" now
  now="$(date +%s)"
  backup_health_set "${BACKUP_HEALTH_STATE}" "${stage}_last_result" "${result}"
  backup_health_set "${BACKUP_HEALTH_STATE}" "${stage}_last_attempt_at" "${now}"
  if [ "${result}" = "success" ]; then
    backup_health_set "${BACKUP_HEALTH_STATE}" "${stage}_success_at" "${now}"
    backup_health_set "${BACKUP_HEALTH_STATE}" "${stage}_last_error_stage" ""
  else
    backup_health_set "${BACKUP_HEALTH_STATE}" "${stage}_last_error_stage" "${detail}"
  fi
}
```

Zastąp `run_once()` wersją, która raportuje każdy etap i zwraca błąd, zamiast ukrywać go:

```bash
run_once() {
  local jwt
  jwt="$(mint_jwt "${JWT_SECRET}" "$(get_super_admin_id)")" || { record_backup_result local failed auth; return 1; }
  run_backup "$jwt" || { record_backup_result local failed create; return 1; }
  prune_old_backups "$jwt" || { record_backup_result local failed prune; return 1; }
  record_backup_result local success
  if [ -n "${S3_BACKUP_ACCESS_KEY:-}" ] && [ -n "${S3_BACKUP_SECRET_KEY:-}" ]; then
    run_s3_sync || { record_backup_result offsite failed upload; return 1; }
    record_backup_result offsite success
  else
    record_backup_result offsite skipped unconfigured
  fi
}
```

Dodaj `- ${DATA_ROOT:-./volumes}/logs:/app/ops-logs` jako zapisywalny volume workerowi `backup-nightly` w Compose.

- [ ] **Step 4: Zmień `check-stack-health.sh`**

Po obliczeniu `LOG_FILE` dodaj:

```bash
# shellcheck source=lib/backup-health.sh
source "${SCRIPT_DIR}/lib/backup-health.sh"
BACKUP_HEALTH_STATE="${STATE_DIR}/backup-health.state"
BACKUP_MAX_AGE_SECONDS="${BACKUP_MAX_AGE_SECONDS_VALUE#BACKUP_MAX_AGE_SECONDS=}"
BACKUP_MAX_AGE_SECONDS="${BACKUP_MAX_AGE_SECONDS:-108000}"
BACKUP_OFFSITE_MAX_AGE_SECONDS="${BACKUP_OFFSITE_MAX_AGE_SECONDS_VALUE#BACKUP_OFFSITE_MAX_AGE_SECONDS=}"
BACKUP_OFFSITE_MAX_AGE_SECONDS="${BACKUP_OFFSITE_MAX_AGE_SECONDS:-108000}"
RESTORE_DRILL_MAX_AGE_SECONDS="${RESTORE_DRILL_MAX_AGE_SECONDS_VALUE#RESTORE_DRILL_MAX_AGE_SECONDS=}"
RESTORE_DRILL_MAX_AGE_SECONDS="${RESTORE_DRILL_MAX_AGE_SECONDS:-3024000}"
RESTORE_DRILL_ENABLED="${RESTORE_DRILL_ENABLED_VALUE#RESTORE_DRILL_ENABLED=}"
```

W `read_env_keys` dodaj odczyt czterech zmiennych powyżej. Przed sekcją URL dodaj:

```bash
check_backup_age() {
  local state_key="$1" max_age="$2" alert_key="$3" title="$4" value last_alert
  value="$(backup_health_get "${BACKUP_HEALTH_STATE}" "${state_key}")"
  if backup_health_is_stale "${now}" "${value}" "${max_age}"; then
    problems=$((problems + 1))
    last_alert="$(state_get "${alert_key}")"
    if [ -z "${last_alert}" ] || [ "${last_alert}" = "0" ] || [ $((now - last_alert)) -ge "${REALERT_SECONDS}" ]; then
      alert "Predikta stack: ${title}" "brak poprawnego wyniku w wymaganym czasie"
      state_set "${alert_key}" "${now}"
    fi
  else
    state_set "${alert_key}" "0"
  fi
}

check_backup_freshness() {
  check_backup_age local_success_at "${BACKUP_MAX_AGE_SECONDS}" alerted:backup-local "backup lokalny nieświeży"
  if [ "$(backup_health_get "${BACKUP_HEALTH_STATE}" offsite_last_result)" != "skipped" ]; then
    check_backup_age offsite_success_at "${BACKUP_OFFSITE_MAX_AGE_SECONDS}" alerted:backup-offsite "backup off-site nieświeży"
  fi
  if [ "${RESTORE_DRILL_ENABLED}" = "true" ]; then
    check_backup_age drill_success_at "${RESTORE_DRILL_MAX_AGE_SECONDS}" alerted:restore-drill "restore drill nieświeży"
  fi
}
```

Wywołaj `check_backup_freshness` przed sekcją URL.

- [ ] **Step 5: Uruchom testy i walidatory**

Run: `bash -n deploy/scripts/backup-cron.sh && bash -n deploy/scripts/check-stack-health.sh && npm run test -- src/test/backupOpsScripts.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add deploy/scripts/backup-cron.sh deploy/scripts/check-stack-health.sh deploy/compose.yaml src/test/backupOpsScripts.test.ts
git commit -m "feat(ops): monitor backup freshness and off-site status"
```

### Task 3: Wybór najnowszego backupu S3

**Files:**

- Modify: `deploy/scripts/s3-backup-sync.mjs:12-160`
- Create: `src/test/s3BackupSync.test.ts`

- [ ] **Step 1: Napisz test selekcji obiektu**

```ts
import { describe, expect, it } from "vitest";
import { selectLatestArchive } from "../../deploy/scripts/s3-backup-sync.mjs";

describe("selectLatestArchive", () => {
  it("wybiera najnowszy plik .tar.gz i ignoruje inne obiekty", () => {
    expect(
      selectLatestArchive([
        { key: "notes.txt", lastModified: new Date("2026-08-19T02:00:00Z") },
        { key: "older.tar.gz", lastModified: new Date("2026-08-18T02:00:00Z") },
        { key: "newest.tar.gz", lastModified: new Date("2026-08-19T02:00:00Z") },
      ]),
    ).toBe("newest.tar.gz");
  });

  it("odrzuca pustą listę archiwów", () => {
    expect(() => selectLatestArchive([])).toThrow("Brak archiwów");
  });
});
```

- [ ] **Step 2: Uruchom test i potwierdź porażkę**

Run: `npm run test -- src/test/s3BackupSync.test.ts`
Expected: FAIL, ponieważ moduł nie eksportuje `selectLatestArchive`.

- [ ] **Step 3: Zrefaktoruj moduł bez zmiany ścieżki uploadu**

Dodaj eksportowaną funkcję:

```js
export function selectLatestArchive(entries) {
  const latest = entries
    .filter((entry) => entry.key.endsWith(".tar.gz") && Number.isFinite(entry.lastModified.getTime()))
    .sort((left, right) => right.lastModified.getTime() - left.lastModified.getTime())[0];
  if (!latest) throw new Error("Brak archiwów .tar.gz w S3.");
  return latest.key;
}
```

Przed obsługą `--download` dodaj:

```js
if (process.argv.includes("--latest-key")) {
  process.stdout.write(`${selectLatestArchive(await listObjects())}\n`);
  return;
}
```

Zastąp końcowe bezwarunkowe uruchomienie przez:

```js
if (process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url) {
  main().catch((error) => fail(error.message));
}
```

- [ ] **Step 4: Uruchom test i kontrolę składni**

Run: `node --check deploy/scripts/s3-backup-sync.mjs && npm run test -- src/test/s3BackupSync.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add deploy/scripts/s3-backup-sync.mjs src/test/s3BackupSync.test.ts
git commit -m "feat(ops): select newest S3 backup for restore drills"
```

### Task 4: Guardy i worker restore drillu

**Files:**

- Create: `deploy/scripts/lib/restore-drill-guards.sh`
- Create: `deploy/scripts/restore-drill-cron.sh`
- Modify: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Dodaj test literalnego guardu bazy scratch**

```ts
it("akceptuje tylko literalną nazwę bazy restore drillu", () => {
  const guards = join(process.cwd(), "deploy/scripts/lib/restore-drill-guards.sh");
  expect(bash(`source "${guards}"; restore_drill_assert_database predikta_restore_drill; echo ok`)).toBe("ok");
  expect(() => bash(`source "${guards}"; restore_drill_assert_database postgres`)).toThrow();
  expect(() => bash(`source "${guards}"; restore_drill_assert_database ""`)).toThrow();
});
```

- [ ] **Step 2: Uruchom test i potwierdź porażkę**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`
Expected: FAIL, ponieważ guard nie istnieje.

- [ ] **Step 3: Dodaj guard i worker**

`restore-drill-guards.sh`:

```bash
#!/usr/bin/env bash
RESTORE_DRILL_DATABASE="predikta_restore_drill"
restore_drill_assert_database() {
  [ "${1:-}" = "${RESTORE_DRILL_DATABASE}" ] || { printf 'Niedozwolona baza restore drillu.\n' >&2; return 1; }
}
restore_drill_stage() {
  case "${1:-}" in download|decrypt|signature|checksums|schema|data|verify|cleanup) printf '%s' "$1";; *) printf 'unknown';; esac
}
```

`restore-drill-cron.sh` musi: wymagać `curl`, `openssl`, `tar`, `sha256sum`, `psql`, `node`; kończyć bez działania przy `RESTORE_DRILL_ENABLED!=true`; pobrać klucz przez `node /app/deploy/scripts/s3-backup-sync.mjs --latest-key`; pobrać archiwum przez `--download`; użyć tej samej komendy OpenSSL co `restore-instance.sh`; wymagać `signature.json`, `checksums.json`, `roles.sql`, `schema.sql`, `data.sql`; uruchomić `psql` z `ON_ERROR_STOP=1` tylko po `restore_drill_assert_database`.

Dodaj funkcje:

```bash
cleanup() {
  psql "${DRILL_DSN}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);" >/dev/null 2>&1 || true
  rm -rf "${WORK_DIR:-}"
}
report() {
  curl -fsS -X POST "${BASE_API_URL:-http://admincore-api:8787}/api/backups/drills/report" \
    -H "Authorization: Bearer ${JWT}" -H "apikey: ${ANON_KEY}" -H "Content-Type: application/json" \
    -d "{\"status\":\"$1\",\"archive_key\":\"${ARCHIVE_KEY}\",\"stage\":\"$2\",\"duration_ms\":$3}" >/dev/null
}
trap cleanup EXIT INT TERM
```

Zapisz `drill_success_at`, `drill_last_attempt_at`, `drill_last_result` i `drill_last_stage` przez `backup_health_set`. Porównaj po restore liczniki `draw_results`, `draw_result_tiers`, `profiles`, `draw_games` z wartościami z manifestu, gdy manifest je zawiera; w przeciwnym razie potwierdź tylko obecność tabel i wymaganych schematów `public`, `auth`, `storage`, `_realtime`.

- [ ] **Step 4: Uruchom test i walidatory**

Run: `bash -n deploy/scripts/lib/restore-drill-guards.sh && bash -n deploy/scripts/restore-drill-cron.sh && npm run test -- src/test/backupOpsScripts.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add deploy/scripts/lib/restore-drill-guards.sh deploy/scripts/restore-drill-cron.sh src/test/backupOpsScripts.test.ts
git commit -m "feat(ops): add guarded monthly restore drill worker"
```

### Task 5: Backendowy audit wyniku drillu

**Files:**

- Modify: `server/backups/service.ts:53-124,850-877,929-1004`
- Modify: `server/backups/router.ts:15-39,145-193`
- Create: `src/test/backupRestoreDrill.test.ts`

- [ ] **Step 1: Napisz test walidacji i audytu**

```ts
import { describe, expect, it, vi } from "vitest";
import { BackupsService } from "../../server/backups/service";

const insert = vi.fn().mockResolvedValue({ error: null });
const serviceClient = { from: vi.fn().mockReturnValue({ insert }) } as never;

it("zapisuje zredagowany audit udanego drillu", async () => {
  await new BackupsService(".runtime/backups-test").reportRestoreDrill({
    actorUserId: "00000000-0000-4000-8000-000000000001",
    status: "succeeded",
    archiveKey: "nightly.tar.gz",
    stage: "verify",
    durationMs: 1200,
    serviceClient,
  });
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({
      action: "backup.restore_drill_succeeded",
      entity_type: "backup_restore_drill",
      details: { archive_key: "nightly.tar.gz", stage: "verify", duration_ms: 1200 },
    }),
  );
});

it("odrzuca niedozwolony etap przed insertem audytu", async () => {
  await expect(
    new BackupsService(".runtime/backups-test").reportRestoreDrill({
      actorUserId: "00000000-0000-4000-8000-000000000001",
      status: "failed",
      archiveKey: "x.tar.gz",
      stage: "password=secret",
      durationMs: 0,
      serviceClient,
    }),
  ).rejects.toMatchObject({ code: "invalid_restore_drill_report", status: 400 });
});
```

- [ ] **Step 2: Uruchom test i potwierdź porażkę**

Run: `npm run test -- src/test/backupRestoreDrill.test.ts`
Expected: FAIL, ponieważ metoda nie istnieje.

- [ ] **Step 3: Dodaj metodę serwisową i trasę**

Dodaj typ wejścia z `status: "succeeded" | "failed"`, etapami `download|decrypt|signature|checksums|schema|data|verify|cleanup`, `archiveKey` do 512 znaków bez znaków kontrolnych oraz `durationMs` jako liczbą całkowitą od 0 do 14 400 000. `reportRestoreDrill()` ma walidować wartości przed wywołaniem istniejącego `writeAuditLog()` i przekazać wyłącznie:

```ts
{
  archive_key: input.archiveKey,
  stage: input.stage,
  duration_ms: input.durationMs,
}
```

Akcja audytu: `backup.restore_drill_succeeded` lub `backup.restore_drill_failed`; `entity_type: "backup_restore_drill"`; `entity_id: null`.

W `router.ts`, przed trasami uploadu, dodaj:

```ts
if (req.method === "POST" && path === "/api/backups/drills/report") {
  if (!(await enforceBackupRateLimit(req, res, auth, "backups.drill_report"))) return true;
  const body = await readLimitedJsonBody(req);
  const result = await backupsService.reportRestoreDrill({
    actorUserId: auth.userId,
    status: body.status,
    archiveKey: body.archive_key,
    stage: body.stage,
    durationMs: body.duration_ms,
    serviceClient: auth.serviceClient,
  });
  writeJson(req, res, 200, result);
  return true;
}
```

Nie dodawaj trasy UI, polityki RLS ani klientowego inserta do `audit_logs`.

- [ ] **Step 4: Uruchom testy jednostkowe**

Run: `npm run test -- src/test/backupRestoreDrill.test.ts src/test/backupsSecurity.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/backups/service.ts server/backups/router.ts src/test/backupRestoreDrill.test.ts
git commit -m "feat(backups): audit scheduled restore drill reports"
```

### Task 6: Compose, konfiguracja i dokumentacja

**Files:**

- Modify: `deploy/compose.yaml:103-147`
- Modify: `Dockerfile.api:15-17`
- Modify: `deploy/.env.example:90-150`
- Modify: `deploy/README.md:123-185`

- [ ] **Step 1: Dodaj test kontraktu Compose**

W `src/test/backupOpsScripts.test.ts` dodaj:

```ts
it("definiuje opt-in worker restore drillu", () => {
  const compose = readFileSync("deploy/compose.yaml", "utf8");
  expect(compose).toContain("restore-drill-monthly:");
  expect(compose).toContain("RESTORE_DRILL_ENABLED");
  expect(compose).toContain("restore-drill-cron.sh");
});
```

- [ ] **Step 2: Uruchom test i potwierdź porażkę**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`
Expected: FAIL na brakującej usłudze.

- [ ] **Step 3: Dodaj service i placeholdery**

Zmień instalację pakietów w `Dockerfile.api` na:

```dockerfile
RUN apt-get update \
  && apt-get install -y --no-install-recommends bash curl openssl postgresql-client python3 wget ca-certificates tar \
  && rm -rf /var/lib/apt/lists/*
```

Dodaj `restore-drill-monthly` obok `backup-nightly`, z `restart: unless-stopped`, `cap_drop: [ALL]`, `no-new-privileges`, użytkownikiem `node:node`, zależnościami `admincore-api` i `db` jako healthy, mountami `./scripts:/app/deploy/scripts:ro` i `${DATA_ROOT:-./volumes}/logs:/app/ops-logs`, bez mountu produkcyjnej bazy danych.

Przekaż wyłącznie `ANON_KEY`, `JWT_SECRET`, `POSTGRES_*`, `BACKUP_SIGNING_KEY`, `BACKUP_ENCRYPTION_KEY`, `S3_BACKUP_*`, `RESTORE_DRILL_*`, `BASE_API_URL=http://admincore-api:8787`; command: `["bash", "/app/deploy/scripts/restore-drill-cron.sh"]`.

Dodaj do `.env.example`:

```dotenv
BACKUP_MAX_AGE_SECONDS=108000
BACKUP_OFFSITE_MAX_AGE_SECONDS=108000
RESTORE_DRILL_ENABLED=false
RESTORE_DRILL_MAX_AGE_SECONDS=3024000
RESTORE_DRILL_DAY=1
RESTORE_DRILL_HOUR=04
RESTORE_DRILL_MINUTE=30
RESTORE_DRILL_CRON_TZ=Europe/Warsaw
RESTORE_DRILL_ONCE=false
```

Uzupełnij README o znaczenie flagi opt-in, interwały, wymagania miejsca na backup i komendę jednorazową `RESTORE_DRILL_ONCE=true docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm restore-drill-monthly`.

- [ ] **Step 4: Zweryfikuj Compose i dokumentację**

Run: `docker compose --env-file deploy/.env -f deploy/compose.yaml config >/dev/null && npm run test -- src/test/backupOpsScripts.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Dockerfile.api deploy/compose.yaml deploy/.env.example deploy/README.md src/test/backupOpsScripts.test.ts
git commit -m "feat(ops): configure monitored monthly restore drills"
```

### Task 7: Pełna weryfikacja i kontrolowany drill

**Files:**

- Modify: `docs/superpowers/specs/2026-08-19-ops-reliability-design.md` — zmień status na `wdrożone` dopiero po poprawnym drillu.

- [ ] **Step 1: Uruchom testy celowane**

Run: `npm run test -- src/test/backupOpsScripts.test.ts src/test/s3BackupSync.test.ts src/test/backupRestoreDrill.test.ts src/test/backupsSecurity.test.ts`
Expected: PASS.

- [ ] **Step 2: Uruchom walidatory skryptów i Compose**

Run: `node --check deploy/scripts/s3-backup-sync.mjs && bash -n deploy/scripts/backup-cron.sh && bash -n deploy/scripts/check-stack-health.sh && bash -n deploy/scripts/restore-drill-cron.sh && docker compose --env-file deploy/.env -f deploy/compose.yaml config >/dev/null`
Expected: PASS.

- [ ] **Step 3: Uruchom pełną kolejność weryfikacji projektu**

Run: `npm run typecheck && npm run lint && npm run test && npm run build`
Expected: wszystkie cztery polecenia kończą się kodem 0.

- [ ] **Step 4: Przeprowadź jednorazowy drill poza produkcyjną bazą**

Run: `RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm restore-drill-monthly`
Expected: w logu sukces weryfikacji, utworzony audit `backup.restore_drill_succeeded`, aktualne `drill_success_at` i brak bazy `predikta_restore_drill` po zakończeniu.

- [ ] **Step 5: Sprawdź stan i brak plaintextów**

Run: `deploy/scripts/check-stack-health.sh && docker compose --env-file deploy/.env -f deploy/compose.yaml exec -T db psql -U postgres -d postgres -tAc "SELECT datname FROM pg_database WHERE datname = 'predikta_restore_drill';"`
Expected: health check kończy się kodem 0, a zapytanie nie zwraca wiersza.

- [ ] **Step 6: Zaktualizuj status specyfikacji i commit**

```bash
git add docs/superpowers/specs/2026-08-19-ops-reliability-design.md
```
