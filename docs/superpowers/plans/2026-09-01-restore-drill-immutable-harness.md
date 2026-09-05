# Restore Drill Immutable Harness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Zastąpić niebezpieczny harness testów wrappera immutable obrazem z własnym entrypointem, który nie wykonuje kodu fixture jako root.

**Architecture:** Zaufany obraz zawiera stały entrypoint i `setpriv`. Test przekazuje readonly source oraz rozłączny writable case; entrypoint kopiuje source do root-owned tmpfs, potem uruchamia wrapper jako UID/GID testu. Wszystkie scenariusze korzystają z jednego helpera.

**Tech Stack:** Dockerfile, Bash, Node.js, Vitest, GitHub Actions.

---

### Task 1: Zbuduj immutable obraz harnessu

**Files:**
- Create: `deploy/test-images/restore-drill-trust-root/Dockerfile`
- Create: `deploy/test-images/restore-drill-trust-root/entrypoint.sh`
- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: Napisz test RED kontraktu obrazu**

Dodaj test wymagający Dockerfile oraz entrypointu bez parametrów kodu fixture:

```ts
expect(entrypoint).toContain('cp -a /source/. /fixture');
expect(entrypoint).toContain('chown -R root:root /fixture');
expect(entrypoint).toContain('setpriv --reuid="$TEST_UID" --regid="$TEST_GID" --clear-groups');
expect(entrypoint).not.toContain('eval');
expect(entrypoint).not.toContain('node ');
```

- [ ] **Step 2: Potwierdź RED**

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "immutable harness trust root"
```

Expected: FAIL, ponieważ obraz i entrypoint nie istnieją.

- [ ] **Step 3: Dodaj obraz i CI digest**

Dockerfile instaluje tylko `bash`, `coreutils`, `util-linux` oraz certyfikowany entrypoint. Entrypoint wymaga liczbowych `TEST_UID`, `TEST_GID`, `WRAPPER_ARGS`; kopiuje readonly source do tmpfs, ustawia root ownership i tryb go-w, dopiero potem uruchamia literalny wrapper path przez `setpriv`. Nie interpretuje argumentów przez shell.

CI pobiera tylko opublikowany digest obrazu, sprawdza local image ID i przekazuje `PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID`. Job PR nie buduje obrazu z checkoutu.

- [ ] **Step 4: Potwierdź GREEN**

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "immutable harness trust root"
```

Expected: PASS.

### Task 2: Zastąp helper i wszystkie fixture

**Files:**
- Modify: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Napisz test RED izolacji mountów**

```ts
expect(sourcePath.startsWith(casePath)).toBe(false);
expect(containerMounts).toContain('/source:ro');
expect(containerMounts).toContain('/case:rw');
expect(containerUser).not.toBe('0');
```

- [ ] **Step 2: Dodaj `runTrustedRestoreFixture`**

Helper tworzy rozłączne katalogi source/case, kopiuje pełny bundle manifestu po patchach, przelicza manifest i literalny hash wrappera. Uruchamia tylko immutable image ID z `--pull=never`, `--network=none`, `--cap-drop=ALL`, `no-new-privileges`, tmpfs, limitami i losową etykietą runu.

Helper zapisuje ID natychmiast po `docker run`. Zagnieżdżony finalizer waliduje ID, image, label, mounty, sieć, limity i security profile, usuwa wyłącznie zweryfikowany ID oraz potwierdza brak kontenera.

- [ ] **Step 3: Zmigruj scenariusze wrappera**

Przenieś wszystkie testy wrappera z kopii `/tmp`: outbox hash, recovery, audit started, descriptor work root, probe lock, recovery baz, image API i cleanup probe. Mocki montuj readonly wyłącznie po zrzuceniu UID; nie montuj Node ani narzędzi bootstrapu trust root.

- [ ] **Step 4: Przekaż tylko allowlistowane środowisko**

Helper przekazuje wrapperowi `COMPOSE_PROJECT_NAME`, `RESTORE_DRILL_*` wymagane przez konkretny test oraz ścieżki `/case`. Nie przekazuje hostowego `PATH`, `.env`, BASH hooks ani sekretów.

- [ ] **Step 5: Potwierdź GREEN**

```bash
npm run test -- src/test/backupOpsScripts.test.ts
```

Expected: PASS przy obrazie; lokalnie bez ID testy harnessu są jawnie skipped, w CI brak ID failuje.

### Task 3: Finalna kontrola

**Files:**
- Verify only: pełny diff

- [ ] **Step 1: Bramka jakości**

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

Expected: wszystkie kończą się kodem 0.

- [ ] **Step 2: Security review**

Zleć `predikta-security-review` dla obrazu, helpera i CI. Wymagaj `APPROVE` przed live drillem.
