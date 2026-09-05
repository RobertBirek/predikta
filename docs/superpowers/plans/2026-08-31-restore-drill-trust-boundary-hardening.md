# Restore Drill Trust Boundary Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Zablokować uruchomienie scratch restore drillu, jeśli lifecycle audytu, bundle wykonywalny, topologia Compose albo ACL odbiegają od ścisłego kontraktu.

**Architecture:** Trzy niezależne pakiety domykają kolejno lifecycle, zaufanie do plików i Compose oraz pełny kontrakt ACL. Każdy pakiet failuje przed kolejnym etapem i posiada testy negatywne bez użycia bazy produkcyjnej.

**Tech Stack:** Bash, Node.js 22, Docker Compose, PostgreSQL, Vitest.

---

## Struktura plików

- `deploy/scripts/run-restore-drill.sh` — kolejność audytu, manifest zaufanego bundle i recovery.
- `deploy/scripts/lib/restore-drill-compose-guard.mjs` — dokładna walidacja rendered Compose.
- `deploy/compose.restore-drill.yaml` — pojedyncze readonly mounty oraz security options scratch.
- `deploy/scripts/lib/restore-drill-technical-acl*.sql` — dwukierunkowe kontrole ról aplikacyjnych i technicznych.
- `src/test/backupOpsScripts.test.ts` — testy kolejności, trust bundle, Compose i izolowanego ACL harnessu.
- `deploy/README.md`, `docs/superpowers/specs/2026-08-23-isolated-postgres-restore-design.md` — kontrakt operacyjny.

### Task 1: Utrwal audit przed sekretami

**Files:**
- Modify: `deploy/scripts/run-restore-drill.sh`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test RED kolejności lifecycle**

Stub Compose ma zapisać każde `create`, `up`, `run` i `exec`. Test wymaga:

```ts
expect(auditStartedIndex).toBeLessThan(firstSecretBearingComposeIndex);
expect(markerWrittenIndex).toBeLessThan(firstSecretBearingComposeIndex);
```

Fetcher, DB, wolumen payloadu i sieci scratch nie mogą zostać utworzone, gdy raport `started` zwróci błąd.

- [ ] **Step 2: Potwierdź RED**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "zapisuje audit started przed scratch"
```

Expected: FAIL, ponieważ preflight Compose powstaje przed markerem.

- [ ] **Step 3: Rozdziel preflight bezsekretowy od startu**

Przenieś `write_audit_outbox` i potwierdzenie `started` przed pierwsze wywołanie Docker Compose tworzące zasób. Renderowanie i statyczny guard muszą działać bez sekretów fetchera; nie przekazuj S3, backupu ani scratch credentials do preflightu. Błąd audytu kończy wrapper przed `compose create`, `up`, `run` i `exec`.

- [ ] **Step 4: Dodaj recovery bez zasobów**

Testuj marker `started` utworzony przed Dockerem: `--recover-scratch` ma idempotentnie wysłać terminalny audit failed, usunąć marker i nie wymagać istniejącego kontenera.

- [ ] **Step 5: Potwierdź GREEN**

Run:

```bash
bash -n deploy/scripts/run-restore-drill.sh && npm run test -- src/test/backupOpsScripts.test.ts -t "audit started przed scratch"
```

Expected: PASS.

### Task 2: Zweryfikuj bundle i dokładny Compose

**Files:**
- Modify: `deploy/scripts/run-restore-drill.sh`
- Modify: `deploy/scripts/lib/restore-drill-compose-guard.mjs`
- Modify: `deploy/compose.restore-drill.yaml`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test RED z podmienionym bundle i zakazanym Compose**

Fixture musi odrzucać symlink, hardlink, zapis group/other, zły owner, plik ponad limitem i hash różny od statycznej allowlisty. Rendered Compose ma zostać odrzucony dla:

```yaml
privileged: true
cap_add: [SYS_ADMIN]
ports: ["5432:5432"]
devices: ["/dev/fuse"]
pid: host
volumes: ["/var/run/docker.sock:/var/run/docker.sock"]
```

- [ ] **Step 2: Potwierdź RED**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "odrzuca niezaufany bundle restore drillu"
```

Expected: FAIL, ponieważ obecny guard sprawdza tylko obecność części pól.

- [ ] **Step 3: Dodaj manifest bundle i dokładną allowlistę Compose**

Wrapper ma iterować po stałej liście wykonywanych lub montowanych plików. Dla każdego wymagać regular file, `nlink=1`, bez symlinków, trusted UID, brak group/other write, limit rozmiaru i SHA-256 z wersjonowanego manifestu. Waliduj katalogi nadrzędne przed otwarciem plików.

Guard ma porównywać pełne listy usług, sieci, mountów, portów, capabilities, devices, namespace’ów i security options do allowlisty. Dodatkowe wartości kończą się błędem. Compose montuje pojedyncze zweryfikowane pliki readonly; runner i fetcher nie montują całego katalogu skryptów.

- [ ] **Step 4: Utwardź harness Docker**

Test wymaga lokalnego image ID przekazanego przez zatwierdzoną zmienną CI, `--pull=never`, `--network=none`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, tmpfs, UID nie-root, limitów CPU/pamięci/PID, etykiet runu i potwierdzonego usunięcia kontenera. Brak image ID w wymaganym jobie kończy test błędem.

- [ ] **Step 5: Potwierdź GREEN**

Run:

```bash
node --check deploy/scripts/lib/restore-drill-compose-guard.mjs && npm run test -- src/test/backupOpsScripts.test.ts -t "niezaufany bundle|dokładny Compose"
```

Expected: PASS.

### Task 3: Odrzuć prawa aplikacyjne i service w obu kierunkach membershipu

**Files:**
- Modify: `deploy/scripts/lib/restore-drill-technical-acl-verify.sql`
- Modify: `deploy/scripts/lib/restore-drill-technical-acl.sql`
- Modify: `src/test/backupOpsScripts.test.ts`
- Modify: `deploy/README.md`
- Modify: `docs/superpowers/specs/2026-08-23-isolated-postgres-restore-design.md`

- [ ] **Step 1: Napisz test RED obu kierunków membershipu**

W izolowanej bazie testowej dodaj dwa łańcuchy:

```sql
GRANT supabase_auth_admin TO authenticated;
GRANT authenticated TO inherited_role;
GRANT inherited_role TO supabase_auth_admin;
```

Każdy kierunek musi zwrócić dokładny token `restore_drill_technical_acl_application_membership_present`. Dodaj też przypadki DML, column ACL, schema USAGE/CREATE i grant option dla `anon`, `authenticated`, `service_role` oraz `PUBLIC`.

- [ ] **Step 2: Potwierdź RED**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "odrzuca role aplikacyjne w ACL restore drillu"
```

Expected: FAIL, ponieważ aktualny verifier analizuje tylko ścieżkę od roli technicznej.

- [ ] **Step 3: Dodaj rekurencyjną kontrolę grafu ról**

Wspólny verifier zbuduje `WITH RECURSIVE` dla obu kierunków `pg_auth_members` i odrzuci dowolne połączenie między rolą techniczną a `anon`, `authenticated` lub `service_role`. Przez `aclexplode` odrzuci ich bezpośrednie, kolumnowe, `PUBLIC` oraz odziedziczone prawa na trzech relacjach i dwóch schematach. Zachowaj wyłącznie allowlistę technicznych direct non-grantable DML/USAGE.

- [ ] **Step 4: Popraw dokumentację**

Usuń twierdzenie, że bootstrap nie wykonuje grantów. Opisz normalizację tylko dla trzech tabel, kontrakt ownerów TOC, zakaz owner restoration, `PUBLIC`, ról aplikacyjnych, `service_role` i membershipów.

- [ ] **Step 5: Potwierdź GREEN**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "ACL restore drillu"
```

Expected: PASS.

### Task 4: Pełna weryfikacja i kontrolowany drill

**Files:**
- Verify only: pełny diff worktree

- [ ] **Step 1: Audyt bezpieczeństwa**

Zleć `predikta-security-review` dla pełnego diffu. Wymagaj APPROVE przed live drillem.

- [ ] **Step 2: Uruchom bramkę jakości**

Run w kolejności:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

Expected: wszystkie polecenia kończą się kodem 0.

- [ ] **Step 3: Uruchom kontrolowany drill**

Run:

```bash
RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true ./deploy/scripts/run-restore-drill.sh --confirm-scratch
```

Expected: `stage=restore result=success`, `stage=verify result=success`, terminalny audit po cleanupie i brak zasobów scratch.
