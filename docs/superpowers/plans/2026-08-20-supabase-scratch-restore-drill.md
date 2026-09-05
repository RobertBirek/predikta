# Scratch Supabase Restore Drill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Odtwarzać backup do izolowanej instancji Supabase/Postgres zamiast pustej bazy PostgreSQL.

**Architecture:** Compose uruchomi `restore-drill-db` z tym samym obrazem i init SQL co `db`, ale z osobnym scratch wolumenem i bez portów. Worker będzie używał wyłącznie hosta `restore-drill-db`, a do raportu połączy się z `admincore-api` przez dedykowaną prywatną sieć audytową. Zweryfikuje backup, odtworzy `schema.sql` oraz `data.sql`, wykona kontrolę i usunie dane scratch.

**Tech Stack:** Docker Compose, Supabase Postgres, Bash, Node.js, Vitest.

---

### Task 1: Prywatna usługa scratch Supabase

**Files:**

- Modify: `deploy/compose.yaml`
- Modify: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test izolacji Compose**

```ts
it("izoluje scratch Supabase bez portów i produkcyjnych wolumenów", () => {
  const compose = readFileSync(composeFile, "utf8");
  const service = compose.slice(compose.indexOf("  restore-drill-db:"), compose.indexOf("  db:"));
  expect(service).toContain('profiles: ["restore-drill"]');
  expect(service).toContain("supabase/postgres:15.8.1.085");
  expect(service).not.toContain("ports:");
  expect(service).not.toContain("${DATA_ROOT:-./volumes}/postgres");
  expect(service).toContain("restore-drill-postgres:/var/lib/postgresql/data");
  expect(service).toContain("networks:");
  expect(service).toContain("- internal");
});
```

- [ ] **Step 2: Potwierdź RED**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`
Expected: FAIL, ponieważ usługa nie istnieje.

- [ ] **Step 3: Dodaj `restore-drill-db`**

Skopiuj definicję `db` jako nową usługę z profilem `restore-drill`. Zachowaj wszystkie mounty init SQL z `deploy/supabase/db/`. Usuń porty i mounty `${DATA_ROOT}`. Dodaj named volume `restore-drill-postgres`, private network `internal`, healthcheck `pg_isready`, `restart: "no"` oraz ten sam `POSTGRES_*`, `JWT_SECRET` i command jak `db`.

- [ ] **Step 4: Potwierdź GREEN**

Run: `npm run test -- src/test/backupOpsScripts.test.ts && docker compose --env-file deploy/.env -f deploy/compose.yaml --profile restore-drill config >/dev/null`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add deploy/compose.yaml src/test/backupOpsScripts.test.ts
```

### Task 2: Scratch DSN i lifecycle workera

**Files:**

- Modify: `deploy/compose.yaml`
- Modify: `deploy/scripts/restore-drill-cron.sh`
- Modify: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test workerowego hosta**

```ts
it("kieruje worker restore wyłącznie do scratch Supabase", () => {
  const script = readFileSync(restoreDrillCronScript, "utf8");
  expect(script).toContain("POSTGRES_HOST:-restore-drill-db");
  expect(script).not.toContain("POSTGRES_HOST:-db");
});
```

- [ ] **Step 2: Potwierdź RED**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`
Expected: FAIL na obecnym hoście `db`.

- [ ] **Step 3: Ustaw worker na scratch DB**

W `restore-drill-monthly` ustaw `POSTGRES_HOST: restore-drill-db`, zależność `restore-drill-db: condition: service_healthy` i profil `restore-drill`. W skrypcie przyjmij wyłącznie `restore-drill-db` jako wartość `POSTGRES_HOST`; każda inna wartość kończy drill błędem przed pobraniem backupu. Zachowaj literalny guard bazy `predikta_restore_drill`.

- [ ] **Step 4: Dodaj hostowy wrapper lifecycle**

Dodaj `deploy/scripts/run-restore-drill.sh`, który wymaga `--confirm-scratch`, uruchamia `docker compose --profile restore-drill up -d restore-drill-db`, wykonuje worker przez `docker compose --profile restore-drill run --rm restore-drill-monthly`, a w `trap` zawsze wykonuje `docker compose --profile restore-drill down -v --remove-orphans`. Worker nie wykonuje poleceń Docker i nie usuwa wolumenów hosta.

- [ ] **Step 5: Potwierdź GREEN**

Run: `bash -n deploy/scripts/restore-drill-cron.sh && bash -n deploy/scripts/run-restore-drill.sh && npm run test -- src/test/backupOpsScripts.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add deploy/compose.yaml deploy/scripts/restore-drill-cron.sh deploy/scripts/run-restore-drill.sh src/test/backupOpsScripts.test.ts
```

### Task 3: Dokumentacja i kontrolowany drill

**Files:**

- Modify: `deploy/README.md`
- Modify: `docs/superpowers/specs/2026-08-20-supabase-scratch-restore-drill-design.md`

- [ ] **Step 1: Uzupełnij runbook**

Dodaj komendę:

```bash
RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true \
  ./deploy/scripts/run-restore-drill.sh --confirm-scratch
```

Wyjaśnij, że scratch usługa nie publikuje portu i jej wolumen zostaje usunięty po drillu.

- [ ] **Step 2: Wykonaj pełną weryfikację**

Run: `npm run typecheck && npm run lint && npm run test && npm run build`
Expected: wszystkie polecenia kończą się kodem 0.

- [ ] **Step 3: Wykonaj drill**

Run: `RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true ./deploy/scripts/run-restore-drill.sh --confirm-scratch`
Expected: systemowy audit sukcesu, kontrola schematów/liczników i cleanup scratch wolumenu.

- [ ] **Step 4: Commit**

```bash
git add deploy/README.md docs/superpowers/specs/2026-08-20-supabase-scratch-restore-drill-design.md
```
