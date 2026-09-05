# Restore Drill Trust Root and Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Zapobiec wykonaniu niezweryfikowanego kodu restore drillu, dostępowi ról login do chronionych obiektów oraz raportowaniu sukcesu przy niepełnym cleanupie.

**Architecture:** Inline trust root w wrapperze weryfikuje tylko dwa bootstrapowe pliki przed ich użyciem; później istniejący bundle verifier sprawdza resztę. Shared SQL verifier blokuje nieallowlistowane role login z efektywnym dostępem, a finalizer obejmuje wszystkie zasoby powstałe przed runem i podczas runu.

**Tech Stack:** Bash, Node.js 22, PostgreSQL, Docker, Vitest.

---

### Task 1: Inline trust root przed `source`

**Files:**
- Modify: `deploy/scripts/run-restore-drill.sh`
- Modify: `deploy/scripts/lib/restore-drill-bundle.manifest.json`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test RED kolejności trust root**

Fixture z canary w `backup-health.sh` i podmienionym `restore-drill-bundle-verify.mjs` ma potwierdzać, że wrapper nie wywołuje `source`, `node`, Compose ani nie odczytuje `.env` przed błędem trust root.

```ts
expect(output).not.toContain("trust-root-canary");
expect(commandLog).not.toMatch(/node|docker compose|--env-file/);
expect(result.status).not.toBe(0);
```

- [ ] **Step 2: Potwierdź RED**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "odrzuca podmieniony trust root restore drillu"
```

Expected: FAIL, ponieważ wrapper źródłuje helper przed weryfikacją.

- [ ] **Step 3: Dodaj descriptorowy verifier inline**

W `run-restore-drill.sh`, przed pierwszym `source` i `node`, dodaj literalne hashe SHA-256 dla `backup-health.sh` i `restore-drill-bundle-verify.mjs`. Inline Bash ma przejść katalogi od `/` do katalogu pliku, odrzucić symlink, `nlink != 1`, owner inny niż root, group/other write, plik większy niż 1 MiB i hash różny od stałej. Użyj `openat` przez mały inline Node tylko po zweryfikowaniu jego binarki z systemowego PATH nie jest możliwe; dlatego implementuj same kontrole przez `stat -Lc`, `readlink -f` i porównanie inode po otwarciu `sha256sum`, a następnie sprawdź inode ponownie. Nie pobieraj ścieżki ani danych pliku z env.

Po sukcesie dopiero `source` helper i uruchom bundle verifier. Błąd wypisuje stały kod `restore_drill_trust_root_invalid` bez ścieżki lub hasha.

- [ ] **Step 4: Zaktualizuj manifest i testy negatywne**

Zaktualizuj hashe bundle po zmianie plików. Testuj symlink, hardlink, writable ancestor, zły owner, writable mode, oversize i hash mismatch. Każdy przypadek ma zwracać dokładnie stały kod, bez canary i bez uruchomienia Compose.

- [ ] **Step 5: Potwierdź GREEN**

Run:

```bash
bash -n deploy/scripts/run-restore-drill.sh && npm run test -- src/test/backupOpsScripts.test.ts -t "trust root restore drillu"
```

Expected: PASS.

### Task 2: Efektywny ACL wszystkich ról login

**Files:**
- Modify: `deploy/scripts/lib/restore-drill-technical-acl-verify.sql`
- Modify: `deploy/scripts/lib/restore-drill-technical-acl.sql`
- Modify: `deploy/scripts/lib/restore-drill-bundle.manifest.json`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test RED roli login poza allowlistą**

W izolowanej bazie dodaj rolę `unexpected_login_role LOGIN`, nadaj jej `SELECT` do `auth.users`, a osobno połącz ją z grantem przez membership. Shared verifier ma zwrócić dokładnie:

```text
restore_drill_technical_acl_unexpected_login_access
```

Rola `LOGIN` bez ACL musi przejść.

- [ ] **Step 2: Potwierdź RED**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "odrzuca nieallowlistowaną rolę login"
```

Expected: FAIL, ponieważ verifier enumeruje tylko trzy role aplikacyjne.

- [ ] **Step 3: Dodaj kontrolę wszystkich ról login**

W shared verifierze iteruj po `pg_roles` z `rolcanlogin`, z wyłączeniem stałych ról system-control `postgres`, `authenticator`, `supabase_admin` oraz dwóch ról technicznych. Dla każdej pozostałej roli sprawdź efektywne `USAGE` i `CREATE` na `auth`/`storage`, `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER` dla trzech tabel, `has_any_column_privilege`, `rolsuper`, ownership i oba kierunki grafu membership. Techniczne role nadal weryfikuj osobno względem dokładnego kontraktu obiektów i uprawnień; dozwolone jest wyłącznie membership `supabase_storage_admin -> authenticator`. Każde naruszenie zwraca jeden stały token bez nazwy roli lub obiektu.

Bootstrap nadal wywołuje shared verifier przed i po grantach. Nie rozszerzaj allowlisty technicznej.

- [ ] **Step 4: Potwierdź GREEN**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "rola login|ACL restore drillu"
```

Expected: PASS.

### Task 3: Cleanup wszystkich zasobów i portable harness

**Files:**
- Modify: `deploy/scripts/run-restore-drill.sh`
- Modify: `src/test/backupOpsScripts.test.ts`
- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: Napisz test RED cleanupu**

Fixture tworzy `STATIC_COMPOSE_ENV_FILE` i wolumen probe bez run ID. Po symulowanym błędzie cleanupu wymagaj:

```ts
expect(markerExists).toBe(true);
expect(terminalAuditSent).toBe(false);
expect(healthState).toContain("drill_cleanup_last_result failed");
```

- [ ] **Step 2: Potwierdź RED**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "nie raportuje sukcesu przy pozostałym probe"
```

Expected: FAIL, ponieważ finalizer sprawdza tylko run-ID resources.

- [ ] **Step 3: Rozszerz finalizer**

Finalizer bezpiecznie usuwa `STATIC_COMPOSE_ENV_FILE` i probe volume, następnie uruchamia pełne `assert_no_instance_resources`. Jeśli którykolwiek zasób albo plik pozostaje, kończy cleanup jako failed, nie wysyła terminalnego success i zachowuje outbox.

- [ ] **Step 4: Napraw root-owned fixture i cleanup harnessu**

Przenieś test trust root do izolowanego kontenera z root-owned fixture. Checkout pozostaje własnością `runner`. Po `docker run` zapisz zweryfikowane ID przed inspekcją. W zagnieżdżonym `finally` usuń tylko ID z właściwym image, label i security profile; po usunięciu potwierdź brak kontenera. Nie wykonuj `chownSync` na plikach repozytorium.

- [ ] **Step 5: Potwierdź GREEN**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "cleanup|trust root"
```

Expected: PASS.

### Task 4: Finalny audyt i kontrolowany drill

**Files:**
- Verify only: pełny diff worktree

- [ ] **Step 1: Uruchom końcowy security review**

Zleć `predikta-security-review`; przed live drillem wymagaj `APPROVE`.

- [ ] **Step 2: Uruchom bramkę jakości**

Run dokładnie w tej kolejności:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

Expected: wszystkie polecenia kończą się kodem 0.

- [ ] **Step 3: Uruchom live drill dopiero po approval**

```bash
RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true ./deploy/scripts/run-restore-drill.sh --confirm-scratch
```

Expected: sukces restore i verify, terminalny audit po cleanupie, brak kontenerów, sieci, wolumenów, env files i markerów runu.
