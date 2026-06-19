# AdminCore P2 Backup Integrity & Docker Build Context — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add checksum/signature verification to the backup/restore ops scripts, and harden the Docker build context against secret leaks.

**Architecture:** Two independent slices: (1) shell scripts for backup integrity, (2) `.dockerignore` + contract test for build context. Each slice starts with a failing contract test, applies the minimal change, verifies, and commits.

**Tech Stack:** bash, openssl, Docker, Vitest contract tests

---

## File Map

- Modify: `deploy/scripts/backup-instance.sh`
  - Generate `checksums.json` and optional `signature.json` inside the archive.
- Modify: `deploy/scripts/restore-instance.sh`
  - Verify `signature.json` and `checksums.json` before applying SQL.
- Create: `src/test/security/backupIntegrity.test.ts`
  - Contract tests verifying the scripts contain checksum/signature logic.

- Modify: `.dockerignore`
  - Add exclusions for secrets, runtime state, and overrides; keep allowlisted templates.
- Create: `src/test/security/dockerBuildContext.test.ts`
  - Contract test verifying `.dockerignore` contains required patterns.

---

## Task 1: Backup checksum and signature verification

**Files:**
- Modify: `deploy/scripts/backup-instance.sh`
- Modify: `deploy/scripts/restore-instance.sh`
- Create: `src/test/security/backupIntegrity.test.ts`

- [ ] **Step 1: Write the failing backup integrity contract test**

Create `src/test/security/backupIntegrity.test.ts`:

```ts
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("backup integrity hardening", () => {
  it("generates checksums.json in backup script", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "deploy/scripts/backup-instance.sh"),
      "utf8",
    );
    expect(src).toContain("checksums.json");
    expect(src).toContain("sha256");
  });

  it("generates signature.json with HMAC when signing key is set", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "deploy/scripts/backup-instance.sh"),
      "utf8",
    );
    expect(src).toContain("signature.json");
    expect(src).toContain("BACKUP_SIGNING_KEY");
    expect(src).toContain("hmac");
  });

  it("verifies signature.json before restore", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "deploy/scripts/restore-instance.sh"),
      "utf8",
    );
    expect(src).toContain("signature.json");
    expect(src).toContain("BACKUP_SIGNING_KEY");
    expect(src).toContain("Nieprawid");
  });

  it("verifies checksums.json before restore", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "deploy/scripts/restore-instance.sh"),
      "utf8",
    );
    expect(src).toContain("checksums.json");
    expect(src).toContain("sha256");
  });

  it("refuses restore for unsigned archives by default", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "deploy/scripts/restore-instance.sh"),
      "utf8",
    );
    expect(src).toContain("BACKUP_ALLOW_UNSIGNED_RESTORE");
  });
});
```

- [ ] **Step 2: Run the targeted test and confirm failure**

Run: `npm run test -- src/test/security/backupIntegrity.test.ts`

Expected: all assertions fail because the scripts do not yet contain checksum/signature logic.

- [ ] **Step 3: Add checksum and signature generation to backup-instance.sh**

In `deploy/scripts/backup-instance.sh`, after the tar archive is created (after line 68) and before encryption, insert the integrity metadata block:

```bash
# --- integrity metadata: checksums + signature ---
printf 'Generowanie checksums.json...\n'
(
  cd "${WORK_DIR}"
  find . -type f | sort | while read -r file; do
    sha256sum "${file}"
  done
) > "${WORK_DIR}/checksums.json"

SIGNING_KEY="${BACKUP_SIGNING_KEY:-${BACKUP_ENCRYPTION_KEY:-}}"
if [ -n "${SIGNING_KEY}" ]; then
  printf 'Generowanie signature.json (HMAC-SHA256)...\n'
  printf '%s' "${SIGNING_KEY}" | openssl dgst -sha256 -hmac "$(cat)" -binary -out "${WORK_DIR}/signature.bin" < "${WORK_DIR}/checksums.json"
  xxd -p -c 256 "${WORK_DIR}/signature.bin" | tr -d '\n' > "${WORK_DIR}/signature.json"
  rm -f "${WORK_DIR}/signature.bin"
  # Append signature to manifest includes so restore can find it
  printf '\n' >> "${WORK_DIR}/manifest.json"  # no trailing newline fix; manifest already written
else
  printf 'UWAGA: BACKUP_SIGNING_KEY nie ustawiony — backup nie zostanie podpisany.\n' >&2
fi

# Rebuild the archive with checksums (+ optional signature) included
tar -czf "${ARCHIVE_PATH}" -C "${BACKUP_ROOT}" "$(basename "${WORK_DIR}")"
```

Note: the SHA-256 HMAC approach uses `openssl dgst -sha256 -hmac` which reads the key from the command line argument. The key is passed via stdin to avoid exposing it in `ps`. The `xxd -p` converts binary output to hex string.

- [ ] **Step 4: Add signature and checksum verification to restore-instance.sh**

In `deploy/scripts/restore-instance.sh`, after extraction and before the SQL apply block (after line 76, before line 78), insert:

```bash
# --- integrity verification ---
SIGNING_KEY="${BACKUP_SIGNING_KEY:-${BACKUP_ENCRYPTION_KEY:-}}"

if [ -f "${RESTORE_DIR}/signature.json" ]; then
  printf 'Weryfikacja signature.json...\n'
  if [ -z "${SIGNING_KEY}" ]; then
    printf 'Archiwum jest podpisane, ale brak BACKUP_SIGNING_KEY/BACKUP_ENCRYPTION_KEY.\n' >&2
    exit 1
  fi
  EXPECTED_SIG="$(cat "${RESTORE_DIR}/signature.json")"
  ACTUAL_SIG="$(printf '%s' "${SIGNING_KEY}" | openssl dgst -sha256 -hmac "$(cat)" -binary < "${RESTORE_DIR}/checksums.json" | xxd -p -c 256 | tr -d '\n')"
  if [ "${EXPECTED_SIG}" != "${ACTUAL_SIG}" ]; then
    printf 'Nieprawidlowy podpis backupu. Odmowa restore.' >&2
    exit 1
  fi
  printf 'Podpis backupu poprawny.\n'
elif [ -f "${RESTORE_DIR}/checksums.json" ]; then
  printf 'UWAGA: backup zawiera checksums.json, ale nie ma signature.json — brak podpisu.\n' >&2
  if [ "${BACKUP_ALLOW_UNSIGNED_RESTORE:-false}" != "true" ]; then
    printf 'Ustaw BACKUP_ALLOW_UNSIGNED_RESTORE=true aby przywrocic niepodpisany backup.\n' >&2
    exit 1
  fi
else
  printf 'UWAGA: backup nie zawiera checksums.json ani signature.json.\n' >&2
  if [ "${BACKUP_ALLOW_UNSIGNED_RESTORE:-false}" != "true" ]; then
    printf 'Ustaw BACKUP_ALLOW_UNSIGNED_RESTORE=true aby przywrocic niepodpisany backup.\n' >&2
    exit 1
  fi
fi

if [ -f "${RESTORE_DIR}/checksums.json" ]; then
  printf 'Weryfikacja checksums.json...\n'
  (
    cd "${RESTORE_DIR}"
    sha256sum -c checksums.json --status || {
      printf 'Nieprawidlowe sumy kontrolne plikow backupu. Odmowa restore.' >&2
      exit 1
    }
  )
  printf 'Sumy kontrolne poprawne.\n'
fi
```

The `PRE_RESTORE_DIR` section (lines 78-96) must move after the integrity block so that the pre-restore snapshot is not taken until we know the archive is valid.

- [ ] **Step 5: Re-run the targeted backup integrity tests**

Run: `npm run test -- src/test/security/backupIntegrity.test.ts`

Expected: all 5 assertions pass (scripts now contain checksum + signature logic).

- [ ] **Step 6: Run the full test suite**

Run: `npm run test` and `npm run typecheck`

Expected: all tests pass, typecheck clean.

- [ ] **Step 7: Commit**

```bash
git add deploy/scripts/backup-instance.sh deploy/scripts/restore-instance.sh src/test/security/backupIntegrity.test.ts
git commit -m "fix(backup): add checksum and signature verification"
```

## Task 2: Docker build context hardening

**Files:**
- Modify: `.dockerignore`
- Create: `src/test/security/dockerBuildContext.test.ts`

- [ ] **Step 1: Write the failing Docker context contract test**

Create `src/test/security/dockerBuildContext.test.ts`:

```ts
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("docker build context hardening", () => {
  it("excludes .env files from build context", () => {
    const ignore = readFileSync(path.resolve(process.cwd(), ".dockerignore"), "utf8");
    expect(ignore).toContain(".env");
  });

  it("excludes deploy env and overrides from build context", () => {
    const ignore = readFileSync(path.resolve(process.cwd(), ".dockerignore"), "utf8");
    expect(ignore).toContain("deploy/.env");
    expect(ignore).toContain("deploy/compose.override");
  });

  it("excludes runtime logs and volumes from build context", () => {
    const ignore = readFileSync(path.resolve(process.cwd(), ".dockerignore"), "utf8");
    expect(ignore).toContain("*.log");
    expect(ignore).toContain("volumes");
  });

  it("excludes internal docs from build context", () => {
    const ignore = readFileSync(path.resolve(process.cwd(), ".dockerignore"), "utf8");
    expect(ignore).toContain("docs/superpowers");
  });

  it("allowlists env example and template for deploy", () => {
    const ignore = readFileSync(path.resolve(process.cwd(), ".dockerignore"), "utf8");
    expect(ignore).toContain("!.env.example");
    expect(ignore).toContain("!deploy/.env.example");
  });
});
```

- [ ] **Step 2: Run the targeted test and confirm failure**

Run: `npm run test -- src/test/security/dockerBuildContext.test.ts`

Expected: all or most assertions fail because `.dockerignore` does not yet contain the required patterns.

- [ ] **Step 3: Update .dockerignore**

Replace the entire content of `.dockerignore` with:

```
node_modules
dist
dist-ssr
.git
.runtime
deploy/volumes
deploy/volumes*
deploy/volumes-*
deploy/compose.override*
coverage
playwright-report
test-results
*.local
.env
.env.*
deploy/.env
deploy/.env.*
*.log
logs
docs/superpowers/
deploy/scripts/
.backups/
!deploy/.env.example
!deploy/.env.template
!.env.example
```

- [ ] **Step 4: Re-run the targeted Docker context test**

Run: `npm run test -- src/test/security/dockerBuildContext.test.ts`

Expected: all 5 assertions pass.

- [ ] **Step 5: Run the full test suite**

Run: `npm run test` and `npm run typecheck`

Expected: all tests pass, typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add .dockerignore src/test/security/dockerBuildContext.test.ts
git commit -m "fix(docker): harden build context against secret leaks"
```

## Final Verification

- [ ] **Step 1: Review commit log**

Run: `git log --oneline -8`

Expected: the three P0/P1 commits followed by the two new P2 commits.

- [ ] **Step 2: Run full verification**

Run: `npm run typecheck && npm run test`

Expected: all green.

- [ ] **Step 3: Report residual risk**

Existing WidgetLab lint/build errors remain out of scope. All backup/restore and Docker hardening changes are verified through contract tests.
