# Restore Drill Trusted Fixture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Uruchamiać testy wrappera z produkcyjnym trust root na root-owned bundle bez obniżania wymagań produkcyjnych.

**Architecture:** Zatwierdzony lokalny kontener kopiuje pełny testowy bundle do root-owned tmpfs, potem `setpriv` uruchamia wrapper jako UID/GID testu. Host zachowuje dostęp tylko do `/case`; mocki systemowe działają w kontenerze po przejściu trust root.

**Tech Stack:** Node.js, Vitest, Docker, Bash.

---

### Task 1: Wspólny root-owned runner fixture

**Files:**
- Modify: `src/test/backupOpsScripts.test.ts`
- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: Napisz test RED wrappera z root-owned bundle**

Dodaj helper testowy, który wymaga kontenera image ID z `PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID`. Test ma potwierdzić uruchomienie wrappera jako UID testu po skopiowaniu bundle do root-owned `/fixture`:

```ts
expect(result.status).toBe(0);
expect(result.stdout).not.toContain("trust-root-canary");
expect(inspect.Config.User).not.toBe("0");
```

- [ ] **Step 2: Potwierdź RED**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "uruchamia fixture restore drillu w zaufanym bundle"
```

Expected: FAIL, ponieważ fixture uruchamia kopię wrappera z `/tmp`.

- [ ] **Step 3: Dodaj helper `runTrustedRestoreFixture`**

Helper ma:

1. Sprawdzić immutable image ID i uruchomić kontener z `--pull=never`, `--network=none`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, limitami CPU/pamięci/PID, tmpfs `/fixture` oraz etykietą losowego run ID.
2. Zamontować source bundle jako `/source:ro` i case data jako `/case:rw`.
3. Użyć stałego entrypointu obrazu do `cp -a /source/. /fixture`, `chown -R root:root /fixture`, `chmod -R go-w /fixture`, a następnie `setpriv --reuid=<test uid> --regid=<test gid> --clear-groups /bin/bash -p /fixture/deploy/scripts/run-restore-drill.sh`.
4. Zapisać ID kontenera natychmiast po `docker run`.
5. Zweryfikować image, label, sieć, mounty i security profile przed usunięciem ID w zagnieżdżonym `finally`; po `docker rm` potwierdzić brak kontenera.

Nie uruchamiaj kodu z `/source` jako root. Helper kopiuje wszystkie pliki z manifestu po patchach fixture i przelicza manifest oraz literalny hash wrappera.

- [ ] **Step 4: Zaktualizuj CI**

CI ma dostarczyć `PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID` jako lokalny immutable ID oraz sprawdzić jego obecność przed testami. Brak obrazu w CI kończy job błędem; lokalnie test może zostać pominięty.

- [ ] **Step 5: Potwierdź GREEN**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts -t "zaufanym bundle"
```

Expected: PASS.

### Task 2: Zmigruj wszystkie fixture wrappera

**Files:**
- Modify: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Zastąp kopie `/tmp` wspólnym helperem**

Zmigruj fixture testów wrappera wymienione w analizie root cause: outbox hash, recovery, audit started, descriptor work root, probe lock, recovery baz, API image oraz cleanup probe. Każdy przypadek przekazuje mocki jako readonly systemowe ścieżki kontenera, nie przez hostowy `PATH`.

- [ ] **Step 2: Zachowaj rzeczywisty Node i manifest**

Nie montuj mocka na systemowym Node. Fixture patchuje wyłącznie kopię source przed kontenerem, następnie helper przelicza pełny manifest. Awarie `backup_health_set` wywołuj mockiem narzędzia po trust root, nie zmianą `backup-health.sh`.

- [ ] **Step 3: Potwierdź GREEN testów operacyjnych**

Run:

```bash
npm run test -- src/test/backupOpsScripts.test.ts
```

Expected: PASS przy skonfigurowanym local image; lokalnie niezwiązane testy bez obrazu mogą jasno raportować skip.

### Task 3: Końcowa bramka

**Files:**
- Verify only: pełny worktree

- [ ] **Step 1: Uruchom bramkę repozytorium**

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

Expected: wszystkie polecenia kończą się kodem 0.

- [ ] **Step 2: Review bezpieczeństwa**

Zleć `predikta-security-review` dla helpera i zmigrowanych fixture. Wymagaj `APPROVE` przed kontynuacją restore drillu.
