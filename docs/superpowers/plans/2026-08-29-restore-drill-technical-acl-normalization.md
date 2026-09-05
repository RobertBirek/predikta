# Restore Drill Technical ACL Normalization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Odtwarzać minimalne, jawne prawa technicznych ról Supabase utracone przez `pg_restore --no-owner`, bez odtwarzania ownershipu źródłowego.

**Architecture:** Runner zweryfikuje statycznym parserem, że podpisany dump deklaruje oczekiwanych właścicieli `auth.users`, `storage.buckets` i `storage.objects`. Po udanym `post-data` uruchomi osobny transakcyjny bootstrap allowlisty ACL, a następnie zachowa istniejący verifier. Błąd kontraktu TOC albo bootstrapu przerwie restore przed verifierem i zwróci wyłącznie stały kod błędu.

**Tech Stack:** Bash, Node.js 22, PostgreSQL, `pg_restore`, `psql`, Vitest.

**Ograniczenia:** Nie używaj `ALTER OWNER`, `GRANT ALL`, `PUBLIC`, `CREATE ROLE`, grantów dla `anon`, `authenticated`, `service_role` ani tabel aplikacyjnych. Bootstrap i verifier odrzucają `PUBLIC`, nieoczekiwany bezpośredni i przechodni membership, ACL kolumn, grant option oraz poszerzone prawa schematu/tabel (`CREATE`, `TRUNCATE`, `REFERENCES`, `TRIGGER`). Jedyną dozwoloną krawędzią techniczną jest systemowa `supabase_storage_admin -> authenticator`; `postgres`, `authenticator` i `supabase_admin` są stałymi rolami system-control, nie odbiorcami kontraktu ACL. Target musi mieć `relkind = 'r'`. Verifier zaczyna od `pg_catalog`, waliduje `pgcrypto` w `extensions` i używa `extensions.digest`. Zakres obejmuje PostgreSQL oraz flagi usług, nie usługi domenowe. Nie twórz commita bez osobnej dyspozycji użytkownika.

---

## Struktura plików

- `deploy/scripts/lib/restore-drill-toc-filter.mjs` — waliduje prywatną listę TOC; otrzyma tryb sprawdzający dokładny kontrakt ownerów technicznych bez wypisywania TOC.
- `deploy/scripts/lib/restore-drill-technical-acl.sql` — nowy, statyczny i transakcyjny bootstrap minimalnych grantów technicznych.
- `deploy/scripts/restore-drill-runner.sh` — uruchamia walidację kontraktu TOC i bootstrap po `post-data`; zwraca allowlistowany błąd `technical_acl_failed`.
- `deploy/scripts/run-restore-drill.sh` — akceptuje i utrwala wyłącznie stały komunikat błędu nowej fazy.
- `deploy/scripts/lib/restore-drill-verify.sql` — zachowuje wymagania DML i dodaje kontrole bezpośrednich ACL, braku praw rozszerzonych i ownershipu `supabase_admin`.
- `src/test/backupOpsScripts.test.ts` — testy RED/GREEN parsera TOC, kolejności runnera, ograniczeń SQL, diagnostyki wrappera i regresji verifiera.
- `docs/superpowers/specs/2026-08-23-isolated-postgres-restore-design.md` oraz `deploy/README.md` — opisują różnicę między zachowanymi ACL dumpa a normalizacją praw wynikających wyłącznie z ownershipu.

### Task 1: Zamknij kontrakt ownerów w podpisanej liście TOC

**Files:**

- Modify: `deploy/scripts/lib/restore-drill-toc-filter.mjs:17-114`
- Modify: `src/test/backupOpsScripts.test.ts:501-566`

- [ ] **Step 1: Napisz test RED dla trzech wymaganych wpisów TOC**

Rozszerz fixture TOC o dokładne wpisy:

```ts
const technicalOwners = [
  "6854; 1259 16385 TABLE auth users supabase_auth_admin",
  "6855; 1259 16386 TABLE storage buckets supabase_storage_admin",
  "6856; 1259 16387 TABLE storage objects supabase_storage_admin",
];
```

Dodaj wywołanie:

```ts
const result = spawnSync("node", [restoreDrillTocFilter, "technical-acl-contract", input], {
  encoding: "utf8",
});
expect(result.status, result.stderr).toBe(0);
expect(`${result.stdout}${result.stderr}`).toBe("");
```

Dla każdego przypadku `missing`, `duplicate`, `wrong-owner`, `suffix`, `control` i wpisu dłuższego niż `MAX_LINE_BYTES` oczekuj kodu niezerowego, pustego stdout/stderr i braku pliku wyjściowego. Test ma potwierdzić, że fixture nie zawiera wartości sekretnych ani ścieżki katalogu tymczasowego w wyjściu.

- [ ] **Step 2: Potwierdź RED**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "filtruje dokładnie jeden ACL wrappera GraphQL"
```

Expected: FAIL, ponieważ helper akceptuje tylko dwa tryby i nie sprawdza trzech ownerów.

- [ ] **Step 3: Dodaj tryb walidacyjny bez outputu**

W `restore-drill-toc-filter.mjs` dodaj stałą tablicę dokładnych wyrażeń regularnych:

```js
const technicalOwnerTargets = [
  /^\d+; \d+ \d+ TABLE auth users supabase_auth_admin$/,
  /^\d+; \d+ \d+ TABLE storage buckets supabase_storage_admin$/,
  /^\d+; \d+ \d+ TABLE storage objects supabase_storage_admin$/,
];
```

Zmień walidację argumentów na dopuszczenie `technical-acl-contract` z dokładnie jednym argumentem wejściowym. Po `parseToc(input)` wymagaj, aby każde wyrażenie pasowało do dokładnie jednego wiersza. Ten tryb kończy się kodem `0` bez `writeAtomically`, stdout i stderr. Pozostałe tryby nadal wymagają `input` i `output`, zachowują dotychczasowy filtr wrappera GraphQL i nie akceptują nowych argumentów.

- [ ] **Step 4: Potwierdź GREEN i brak regresji filtrów**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "filtruje dokładnie jeden ACL wrappera GraphQL"
```

Expected: PASS.

Run:

```bash
node --check deploy/scripts/lib/restore-drill-toc-filter.mjs
```

Expected: kod `0`.

### Task 2: Dodaj statyczny bootstrap minimalnych ACL

**Files:**

- Create: `deploy/scripts/lib/restore-drill-technical-acl.sql`
- Modify: `deploy/scripts/lib/restore-drill-verify.sql:112-130`
- Modify: `src/test/backupOpsScripts.test.ts:849-885,6706-6819`

- [ ] **Step 1: Napisz test RED kontraktu bootstrapu**

Dodaj test statyczny wymagający nowego pliku oraz następujących fragmentów:

```ts
expect(technicalAcl).toContain("BEGIN;");
expect(technicalAcl).toContain("SET LOCAL search_path = pg_catalog;");
expect(technicalAcl).toContain("GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;");
expect(technicalAcl).toContain("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE auth.users TO supabase_auth_admin;");
expect(technicalAcl).toContain("GRANT USAGE ON SCHEMA storage TO supabase_storage_admin;");
expect(technicalAcl).toContain(
  "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE storage.buckets, storage.objects TO supabase_storage_admin;",
);
expect(technicalAcl).toContain("owner.rolname = 'supabase_admin'");
expect(technicalAcl).toContain("COMMIT;");
expect(technicalAcl).not.toMatch(/\bALTER\s+OWNER\b|\bGRANT\s+ALL\b|\bPUBLIC\b|\bCREATE\s+ROLE\b/);
expect(technicalAcl).not.toContain("audit_logs");
```

Dodaj też oczekiwania, że verifier sprawdza `USAGE` na `auth` dla `supabase_auth_admin`, `USAGE` na `storage` dla `supabase_storage_admin`, pełne DML obu ról oraz brak `TRUNCATE`, `REFERENCES` i `TRIGGER` jako bezpośrednich ACL dla tych ról.

- [ ] **Step 2: Potwierdź RED**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "bootstrappuje i weryfikuje kompatybilną funkcję pg_graphql"
```

Expected: FAIL, ponieważ plik normalizacji ACL nie istnieje.

- [ ] **Step 3: Utwórz transakcyjny SQL z allowlistą**

W nowym pliku zastosuj strukturę:

```sql
BEGIN;

SET LOCAL search_path = pg_catalog;

SELECT set_config('predikta.restore_drill_expected_run_id', :'expected_run_id', true);

DO $$
DECLARE
  expected record;
  required_privilege text;
BEGIN
  IF current_database() <> 'predikta_restore_drill' THEN
    RAISE EXCEPTION 'restore_drill_wrong_database';
  END IF;
  IF current_setting('predikta.restore_drill_run_id', true)
       IS DISTINCT FROM current_setting('predikta.restore_drill_expected_run_id', true) THEN
    RAISE EXCEPTION 'restore_drill_wrong_run_marker';
  END IF;
  FOR expected IN
    SELECT * FROM (VALUES
      ('auth', 'users', 'supabase_auth_admin'),
      ('storage', 'buckets', 'supabase_storage_admin'),
      ('storage', 'objects', 'supabase_storage_admin')
    ) AS contract(schema_name, table_name, role_name)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = expected.role_name)
       OR NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = expected.schema_name)
       OR to_regclass(format('%I.%I', expected.schema_name, expected.table_name)) IS NULL THEN
      RAISE EXCEPTION 'restore_drill_technical_acl_prerequisite_missing';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_class relation
      JOIN pg_namespace schema ON schema.oid = relation.relnamespace
      JOIN pg_roles owner ON owner.oid = relation.relowner
      WHERE schema.nspname = expected.schema_name
        AND relation.relname = expected.table_name
        AND owner.rolname = 'supabase_admin'
    ) THEN
      RAISE EXCEPTION 'restore_drill_technical_acl_owner_invalid';
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_class relation
      JOIN pg_namespace schema ON schema.oid = relation.relnamespace
      JOIN pg_roles grantee ON grantee.rolname = expected.role_name
      CROSS JOIN LATERAL aclexplode(coalesce(relation.relacl, acldefault('r', relation.relowner))) privilege
      WHERE schema.nspname = expected.schema_name
        AND relation.relname = expected.table_name
        AND privilege.grantee = grantee.oid
        AND (privilege.is_grantable OR privilege.privilege_type NOT IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE'))
    ) THEN
      RAISE EXCEPTION 'restore_drill_technical_acl_preexisting_privilege';
    END IF;
  END LOOP;
END;
$$;

GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE auth.users TO supabase_auth_admin;
GRANT USAGE ON SCHEMA storage TO supabase_storage_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE storage.buckets, storage.objects TO supabase_storage_admin;

DO $$
DECLARE
  expected record;
  required_privilege text;
BEGIN
  FOR expected IN
    SELECT * FROM (VALUES
      ('auth', 'users', 'supabase_auth_admin'),
      ('storage', 'buckets', 'supabase_storage_admin'),
      ('storage', 'objects', 'supabase_storage_admin')
    ) AS contract(schema_name, table_name, role_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_namespace schema
      JOIN pg_roles grantee ON grantee.rolname = expected.role_name
      CROSS JOIN LATERAL aclexplode(coalesce(schema.nspacl, acldefault('n', schema.nspowner))) privilege
      WHERE schema.nspname = expected.schema_name
        AND privilege.grantee = grantee.oid
        AND privilege.privilege_type = 'USAGE'
        AND NOT privilege.is_grantable
    ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_usage_missing'; END IF;
    FOREACH required_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_class relation
        JOIN pg_namespace schema ON schema.oid = relation.relnamespace
        JOIN pg_roles grantee ON grantee.rolname = expected.role_name
        CROSS JOIN LATERAL aclexplode(coalesce(relation.relacl, acldefault('r', relation.relowner))) privilege
        WHERE schema.nspname = expected.schema_name AND relation.relname = expected.table_name
          AND privilege.grantee = grantee.oid AND privilege.privilege_type = required_privilege
          AND NOT privilege.is_grantable
      ) THEN RAISE EXCEPTION 'restore_drill_technical_acl_dml_missing'; END IF;
    END LOOP;
  END LOOP;
END;
$$;

COMMIT;
```

W bloku `DO` wymagaj ról `supabase_auth_admin` i `supabase_storage_admin`, schematów `auth` i `storage`, tabel `auth.users`, `storage.buckets`, `storage.objects`, `relkind = 'r'` i ownera `supabase_admin` każdej tabeli. Przed grantami odrzuć `PUBLIC`, bezpośredni i przechodni membership, ACL kolumn, grant option, `CREATE` na schemacie oraz `TRUNCATE`, `REFERENCES`, `TRIGGER` na tabeli. Po grantach wymagaj przez `aclexplode` bezpośrednich, niegrantowalnych wpisów DML i `USAGE`; nie używaj `has_table_privilege`, ponieważ uwzględnia `PUBLIC` i membership.

W verifierze zachowaj istniejące `has_table_privilege` jako test efektywnego dostępu. Dodaj kontrole ownerów `supabase_admin`, bezpośredniego `USAGE`, wymaganych czterech bezpośrednich praw DML i braku praw rozszerzonych. Użyj stałych tokenów `restore_drill_technical_acl_*` dla każdego błędu, aby parser diagnostyki mógł je allowlistować z pliku SQL.

Test behawioralny uruchamia wyłącznie wcześniej dostępny lokalny obraz PostgreSQL, najpierw rozwiązany do image ID. Kontener ma `--pull=never`, `--network none` oraz limity CPU, pamięci i PID; brak obrazu powoduje jawne pominięcie testu bez pobierania. Każdy przypadek macierzy dostaje świeżą bazę w tym kontenerze, a `REVOKE` globalnego membershipu jest wykonywany w `finally`. Macierz porównuje literalny token SQL dla `PUBLIC`, membershipu, ACL kolumny, grant option, każdego poszerzonego prawa i błędnego relkindu oraz porównuje dokładną listę grantów wariantu akceptowanego. Harness nie używa sekretów ani produkcyjnych DSN.

- [ ] **Step 4: Potwierdź GREEN**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "bootstrappuje i weryfikuje kompatybilną funkcję pg_graphql"
```

Expected: PASS.

Run:

```bash
git diff --check
```

Expected: kod `0`.

### Task 3: Włącz kontrakt i bootstrap do restore runnera

**Files:**

- Modify: `deploy/scripts/restore-drill-runner.sh:13-25,334-399`
- Modify: `deploy/scripts/run-restore-drill.sh:1242-1273,1389-1395`
- Modify: `src/test/backupOpsScripts.test.ts:568-732,734-775,2416-2606`

- [ ] **Step 1: Napisz test RED kolejności i błędów fail-closed**

W teście faz restore dodaj własny `technicalAclPath` i podstaw go w kopii runnera obok `BOOTSTRAP_PATH`. Fixture `pg_restore --list` musi zawierać trzy wpisy z Task 1. Stub `psql` ma rozróżniać plik `restore-drill-technical-acl.sql` i kończyć się kodem kontrolowanym przez `PSQL_TECHNICAL_ACL_EXIT`.

Wymagaj kolejności:

```ts
expect(commands.indexOf("--section=post-data")).toBeLessThan(commands.lastIndexOf("restore-drill-technical-acl.sql"));
```

Przy `PSQL_TECHNICAL_ACL_EXIT=1` oczekuj dokładnie:

```ts
expect(result.stdout).toBe("stage=restore result=failed code=technical_acl_failed\n");
expect(commands).not.toContain("stage=verify result=success");
```

Dodaj przypadek TOC z ownerem `postgres` dla `auth.users`. Oczekuj `stage=restore result=failed code=technical_acl_contract_failed`, braku wywołania pliku ACL, braku `data` i `post-data` oraz braku danych TOC w stdout/stderr.

Rozszerz test wrappera o akceptację tylko dwóch nowych literalnych rekordów:

```ts
"stage=restore result=failed code=technical_acl_contract_failed";
"stage=restore result=failed code=technical_acl_failed";
```

Odrzuć suffix, wieloliniowy payload i dowolny inny kod.

- [ ] **Step 2: Potwierdź RED**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "odtwarza dump w fazach pre-data"
```

Expected: FAIL, ponieważ runner nie sprawdza kontraktu technicznych ownerów ani nie uruchamia pliku ACL.

- [ ] **Step 3: Zmień runner i parser wrappera**

Dodaj stałą:

```bash
readonly TECHNICAL_ACL_PATH=/app/deploy/scripts/lib/restore-drill-technical-acl.sql
```

Dodaj funkcje:

```bash
assert_technical_acl_toc_contract() {
  node "$TOC_FILTER_PATH" technical-acl-contract "$TOC_LIST_PATH" >/dev/null 2>&1 ||
    fail restore technical_acl_contract_failed
}

bootstrap_technical_acl() {
  [ -f "$TECHNICAL_ACL_PATH" ] && [ ! -L "$TECHNICAL_ACL_PATH" ] ||
    fail restore technical_acl_failed
  PGPASSWORD="$POSTGRES_PASSWORD" psql -X --no-psqlrc \
    --host "$RESTORE_DRILL_HOST" --port "$POSTGRES_PORT" \
    --username "$RESTORE_DRILL_DB_USER" --dbname "$RESTORE_DRILL_TARGET_DATABASE" \
    -v ON_ERROR_STOP=1 -v expected_run_id="$RESTORE_DRILL_RUN_ID" \
    --file "$TECHNICAL_ACL_PATH" >/dev/null 2>&1 || fail restore technical_acl_failed
}
```

W `prepare_toc_lists` wywołaj `assert_technical_acl_toc_contract` po `pg_restore --list`, przed tworzeniem list restore. W `restore_payload` wywołaj `bootstrap_technical_acl` bezpośrednio po udanym `restore_payload_phase post-data ""`; cleanup plików TOC pozostaje wykonywany przez trap także przy obu błędach.

W `run-restore-drill.sh` dodaj oba kody do dokładnych allowlist `parse_restore_failure_output`, `is_safe_restore_diagnostic_line` i warunku persystencji. Nie dodawaj surowego stdout, stderr, ścieżki pliku ani metadanych TOC do audytu.

- [ ] **Step 4: Potwierdź GREEN**

Run:

```bash
bash -n deploy/scripts/restore-drill-runner.sh && bash -n deploy/scripts/run-restore-drill.sh
```

Expected: kod `0`.

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "odtwarza dump w fazach pre-data"
```

Expected: PASS.

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "dopuszcza i utrwala wyłącznie literalną diagnozę bootstrap_failed"
```

Expected: PASS po rozszerzeniu fixture o dwa nowe stałe kody, bez zmiany nazwy testu.

### Task 4: Zaktualizuj kontrakt operacyjny i wykonaj końcową walidację

**Files:**

- Modify: `docs/superpowers/specs/2026-08-23-isolated-postgres-restore-design.md:16-23,81-92,120-138`
- Modify: `deploy/README.md` — sekcja miesięcznego restore drillu
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Uzupełnij dokumentację bez zmiany zakresu drillu**

W specyfikacji i README zapisz, że `--no-owner` zachowuje jawne ACL z dumpa, a osobny, statyczny krok normalizuje tylko ownership-derived DML i `USAGE` dla trzech tabel technicznych. Wymień dokładną macierz z Task 2, kontrolę source ownerów przez TOC oraz zakaz odtworzenia ownerów. Zachowaj deklaracje `services_tested=false`, `storage_files_restored=false` i `vault_decryption_tested=false`.

- [ ] **Step 2: Uruchom testy fokusowe i kontrole składni**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts
```

Expected: PASS.

Run:

```bash
node --check deploy/scripts/lib/restore-drill-toc-filter.mjs && bash -n deploy/scripts/restore-drill-runner.sh && bash -n deploy/scripts/run-restore-drill.sh && git diff --check
```

Expected: kod `0`.

- [ ] **Step 3: Wykonaj review bezpieczeństwa przed live drillem**

Zleć `predikta-security-review` dla pełnego diffu. Review musi potwierdzić: target pozostaje `supabase_admin`, parser TOC akceptuje wyłącznie trzy pełne wpisy, bootstrap używa jawnej allowlisty, nie nadaje praw aplikacyjnych ani rozszerzonych oraz terminalny audit powstaje po cleanupie.

- [ ] **Step 4: Uruchom kontrolowany restore drill**

Run:

```bash
RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true \
  ./deploy/scripts/run-restore-drill.sh --confirm-scratch
```

Expected: kod `0`, `stage=restore result=success` oraz `stage=verify result=success`.

- [ ] **Step 5: Potwierdź cleanup i zdrowie produkcyjnego stacka**

Run:

```bash
./deploy/scripts/check-stack-health.sh
```

Expected: kod `0`.

Sprawdź, że stan drillu zawiera dokładnie:

```text
drill_last_result=success
drill_cleanup_last_result=success
drill_audit_last_result=success
```

Następnie sprawdź brak kontenerów, sieci, wolumenów, katalogu roboczego, plaintextów i prywatnego markera powiązanych z run ID. Nie uruchamiaj ręcznego `psql` ani `pg_restore` wobec bazy produkcyjnej.

- [ ] **Step 6: Uruchom obowiązkową bramkę repozytorium**

Run w tej kolejności:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

Expected: wszystkie polecenia kończą się kodem `0`.
