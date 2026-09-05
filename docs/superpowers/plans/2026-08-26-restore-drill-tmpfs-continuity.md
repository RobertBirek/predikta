# Restore Drill Tmpfs Continuity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Utrzymać zweryfikowany payload `scratch_full_v1` w tmpfs między fetcherem i runnerem oraz zagwarantować, że błędne wyjście runnera nie zatruje outboxa audytu.

**Architecture:** Aktywny runner montuje payload tylko do odczytu przez cały drill, dzięki czemu local-driver tmpfs nie zostaje odmontowany po zakończeniu jednorazowego fetchera. Wrapper wykonuje tryby runnera przez `compose exec`. Hash backupu trafia do trwałego stanu dopiero po udanym wykonaniu runnera i walidacji formatu.

**Tech Stack:** Bash, Docker Compose 5, Docker local-driver tmpfs, Node.js 22, Vitest.

**Tryb pracy:** Nie twórz commitów. Nie zmieniaj `deploy/scripts/init-instance.sh`, `deploy/scripts/restore-instance.sh` ani `src/test/deploy/restoreInstanceContract.test.ts`.

---

## Struktura plików

- `deploy/compose.restore-drill.yaml` — aktywny runner podtrzymujący mount payloadu `:ro`.
- `deploy/scripts/run-restore-drill.sh` — start i walidacja runnera, polecenia `compose exec`, bezpieczne przypisanie hasha oraz lifecycle.
- `src/test/backupOpsScripts.test.ts` — kontrakt ciągłości tmpfs, topologii runnera, sanitacji hasha i cleanupu.
- `docs/superpowers/specs/2026-08-23-isolated-postgres-restore-design.md` — zatwierdzony projekt.

### Task 1: Aktywny runner podtrzymuje tmpfs

**Files:**

- Modify: `deploy/compose.restore-drill.yaml:94-122`
- Modify: `deploy/scripts/run-restore-drill.sh:552-590, 750-787, 1261-1273`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test RED dla lifecycle runnera**

Dodaj test wymagający:

```ts
expect(runnerService).toContain('command: ["sleep", "infinity"]');
expect(wrapper).toContain("up -d --wait --wait-timeout 120 restore-drill-db restore-drill-runner");
expect(wrapper).toContain("assert_scratch_runner_container");
expect(wrapper).toContain("exec -T restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --check-db");
expect(wrapper).not.toContain(
  "run --rm --no-deps restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --check-db",
);
```

Rozszerz istniejący stub Compose tak, aby `up` tworzył aktywny kontener runnera, a `exec` wykonywał tryby bez tworzenia nowego kontenera. Test ma potwierdzić kolejność: start runnera, check DB, fetcher, hash, restore, cleanup.

- [ ] **Step 2: Potwierdź RED**

Run: `npm run test -- src/test/backupOpsScripts.test.ts -t "utrzymuje payload tmpfs"`
Expected: FAIL, ponieważ runner kończy się po jednorazowym `compose run`.

- [ ] **Step 3: Zmień command runnera i uruchamianie wrappera**

W Compose ustaw:

```yaml
command: ["sleep", "infinity"]
```

W wrapperze uruchom oba stałe komponenty:

```bash
run_restore_drill_compose up -d --wait --wait-timeout 120 restore-drill-db restore-drill-runner
assert_scratch_db_container
assert_scratch_runner_container
run_restore_drill_compose exec -T restore-drill-runner \
  bash /app/deploy/scripts/restore-drill-runner.sh --check-db
```

Zastąp pozostałe jednorazowe wywołania runnera przez `exec -T`. Fetcher ma pozostać `run --rm --no-deps`, a jego kontener musi zakończyć się przed odczytem hasha.

- [ ] **Step 4: Dodaj runtime guard runnera**

`assert_scratch_runner_container` ma wymagać dokładnie jednego aktywnego kontenera oraz sprawdzać:

```text
image == RESTORE_DRILL_API_IMAGE_ID
labels == instance|run_id|project|restore-drill-runner
ReadonlyRootfs == true
Config.User == RESTORE_DRILL_WORKER_UID:RESTORE_DRILL_WORKER_GID
brak HostPort
jedyna sieć == restore-drill-scratch-RUN_ID
restore-drill-payload-RUN_ID -> /payload, RW=false
bind deploy/scripts -> /app/deploy/scripts, RW=false
```

Walidacja renderowanego Compose ma dodatkowo wymagać `runner.command` równego `sleep infinity`.

- [ ] **Step 5: Potwierdź GREEN**

Run: `npm run test -- src/test/backupOpsScripts.test.ts -t "utrzymuje payload tmpfs"`
Expected: PASS.

Run: `bash -n deploy/scripts/run-restore-drill.sh && npm run test -- src/test/backupOpsScripts.test.ts`
Expected: PASS.

### Task 2: Hash nie może zatruć outboxa

**Files:**

- Modify: `deploy/scripts/run-restore-drill.sh:451-500, 1265-1273`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test RED błędu `--backup-id-hash`**

Stub runnera ma zwrócić stdout `stage=payload result=failed code=missing_dump` oraz kod `1`. Test ma sprawdzić, że zapisany marker zawiera:

```ts
expect(marker.backup_id_hash).toBeNull();
expect(marker.desired_terminal_status).toBe("failed");
expect(marker.cleanup_result).toBe("success");
```

Dodaj kontrakt statyczny:

```ts
expect(wrapper).toContain('backup_id_hash_candidate=""');
expect(wrapper).toContain('BACKUP_ID_HASH="$backup_id_hash_candidate"');
expect(wrapper.indexOf('[[ "$backup_id_hash_candidate" =~ ^[a-f0-9]{64}$ ]]')).toBeLessThan(
  wrapper.indexOf('BACKUP_ID_HASH="$backup_id_hash_candidate"'),
);
```

- [ ] **Step 2: Potwierdź RED**

Run: `npm run test -- src/test/backupOpsScripts.test.ts -t "nie zapisuje błędu runnera jako hash"`
Expected: FAIL, ponieważ wynik nieudanego command substitution trafia obecnie do `BACKUP_ID_HASH`.

- [ ] **Step 3: Wprowadź kandydata hasha**

Zastąp bezpośrednie przypisanie:

```bash
backup_id_hash_candidate=""
if ! backup_id_hash_candidate="$(run_restore_drill_compose exec -T restore-drill-runner \
  bash /app/deploy/scripts/restore-drill-runner.sh --backup-id-hash)"; then
  die 'Nie można odczytać hasha backupu restore drillu'
fi
[[ "$backup_id_hash_candidate" =~ ^[a-f0-9]{64}$ ]] || die 'Nieprawidłowy hash backupu restore drillu'
BACKUP_ID_HASH="$backup_id_hash_candidate"
write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu'
```

Nie rozszerzaj parsera outboxa o nieprawidłowe hashe. Reader ma nadal akceptować tylko `null` albo `64 × [a-f0-9]`.

- [ ] **Step 4: Potwierdź GREEN**

Run: `npm run test -- src/test/backupOpsScripts.test.ts -t "nie zapisuje błędu runnera jako hash"`
Expected: PASS.

Run: `bash -n deploy/scripts/run-restore-drill.sh && npm run test -- src/test/backupOpsScripts.test.ts`
Expected: PASS.

### Task 3: Domknięcie istniejącego markera audytu

**Files:**

- Runtime state only: `deploy/volumes/backup-health/restore-drill-outbox/predikta/pending-audit-a2ab0fc72d6290e93e831a5df996507c.json`

- [ ] **Step 1: Potwierdź warunki naprawy**

Sprawdź brak kontenerów, wolumenów, sieci, pliku env i katalogu roboczego dla run ID `a2ab0fc72d6290e93e831a5df996507c`. Marker musi należeć do bieżącego UID, mieć tryb `0600`, dokładnie 11 kluczy, `start_confirmed=true`, `stage=fetch`, `desired_terminal_status=failed`, `cleanup_result=success` oraz dokładny wadliwy hash:

```text
stage=payload result=failed code=missing_dump
```

- [ ] **Step 2: Znormalizuj wyłącznie pole hasha**

Jednorazowy skrypt Node ma ponownie zweryfikować wszystkie warunki ze Step 1, zapisać kopię obiektu z `backup_id_hash: null` do pliku tymczasowego `0600`, wykonać `fsync`, atomowe `rename` i `fsync` katalogu. Nie zmieniaj pozostałych pól.

- [ ] **Step 3: Uruchom standardowe recovery**

Run: `./deploy/scripts/run-restore-drill.sh --recover-scratch`
Expected: kod `0`, terminalny audit `failed` potwierdzony przez backend, pusty outbox i brak zasobów runu.

### Task 4: Kontrolowany drill i bramka jakości

**Files:**

- Verify only: bieżący niecommitowany diff

- [ ] **Step 1: Review bezpieczeństwa przed live runem**

Audyt ma potwierdzić: fetcher jako jedyny ma egress i sekrety S3; runner ma payload `:ro`, wewnętrzną sieć i brak sekretów S3; DB nie publikuje portów; audit zachowuje sekwencję `started → failed|succeeded`; cleanup pozostaje fail-closed.

- [ ] **Step 2: Uruchom kontrolowany drill**

Run:

```bash
RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true \
  ./deploy/scripts/run-restore-drill.sh --confirm-scratch
```

Expected: kod `0`, `stage=restore result=success` i `stage=verify result=success`.

- [ ] **Step 3: Potwierdź lifecycle po drill**

Wymagane wartości stanu:

```text
drill_last_result=success
drill_cleanup_last_result=success
drill_audit_last_result=success
```

Outbox ma być pusty. Docker nie może zawierać kontenerów, wolumenów ani sieci oznaczonych instancją drillu. Katalog runu i plaintexty muszą nie istnieć.

- [ ] **Step 4: Sprawdź produkcyjny stack**

Run: `./deploy/scripts/check-stack-health.sh`
Expected: PASS.

Run: `docker compose --env-file deploy/.env -f deploy/compose.yaml ps`
Expected: wszystkie wymagane usługi działają bez nowych restartów.

- [ ] **Step 5: Review całego diffu**

Sprawdź `git status`, `git diff`, `git diff --check` i wykonaj audyt bezpieczeństwa. Nie cofaj chronionych zmian innych sesji.

- [ ] **Step 6: Uruchom pełną bramkę w wymaganej kolejności**

Run kolejno:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

Expected: wszystkie polecenia kończą się kodem `0`.

### Task 5: Rootowy stan lifecycle i diagnostyki

**Files:**

- Modify: `deploy/scripts/run-restore-drill.sh`
- Modify: `deploy/scripts/restore-drill-cron.sh`
- Modify: `deploy/README.md`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test RED prywatnego katalogu stanu**

Test ma wymagać `${DATA_ROOT}/restore-drill-state/<instance>` jako jedynej ścieżki outboxa i diagnostyki wrappera. Katalog instancji ma należeć do bieżącego UID, mieć `0700`, nie być symlinkiem i znajdować się pod kanonicznym `DATA_ROOT` należącym do operatora oraz niezapisywalnym przez grupę ani innych.

- [ ] **Step 2: Dodaj blokadę migracyjną**

Przed nowym runem i recovery sprawdź stary `${DATA_ROOT}/backup-health/restore-drill-outbox/<instance>`. Niepusty katalog kończy polecenie błędem bez przenoszenia, usuwania ani odczytu markerów. Pusty katalog nie wpływa na nowy stan.

- [ ] **Step 3: Przenieś outbox, diagnostykę i locki**

Użyj prywatnego katalogu instancji dla:

```text
pending-audit-<run-id>.json
restore-diagnostic
restore-diagnostic.lock
```

Zapis i clear działają jako bieżący operator, zachowują `O_EXCL|O_NOFOLLOW`, walidację `dev/ino`, pełny zapis, `fsync`, atomowe `rename` i `fsync` katalogu. Wrapper nie wykonuje operacji root na ścieżkach zapisywalnych przez workera.

- [ ] **Step 4: Rozdziel legacy cron**

`restore-drill-cron.sh` nie może zapisywać ani usuwać diagnostyki wrappera. Jego legacy diagnostic pozostaje w `backup-health` pod odrębną nazwą i nie jest czyszczony przez wrapper.

- [ ] **Step 5: Potwierdź GREEN i uruchom drill**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts
bash -n deploy/scripts/run-restore-drill.sh
bash -n deploy/scripts/restore-drill-cron.sh
git diff --check
```

Expected: PASS. Po review bezpieczeństwa ponów kontrolowany drill i sprawdź prywatny katalog stanu, audit, cleanup oraz health stacka.
