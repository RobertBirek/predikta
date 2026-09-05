# Restore Drill Verifier Diagnostics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Emit a bounded, allowlisted verifier failure token without exposing psql stderr, SQL paths, or database data.

**Architecture:** A standalone Node parser builds its allowlist solely from the trusted verifier SQL, reads bounded stderr, and prints one verifier token or `unknown`. The runner pipes verifier stderr into that parser; the wrapper accepts and persists only the exact structured line and rejects details that are absent from the verifier source.

**Tech Stack:** Node.js ESM, Bash, Vitest.

---

### Task 1: Verifier Diagnostic Parser

**Files:**

- Create: `deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Write failing parser tests**

Add tests that invoke `node restore-drill-verify-diagnostic-parser.mjs <verifier-path>` with psql stderr and expect only `restore_drill_wrong_database\n`; include non-allowlisted, malformed, secret-bearing, multi-error and over-8-KiB inputs.

- [ ] **Step 2: Verify RED**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: parser tests fail because the parser file does not exist.

- [ ] **Step 3: Implement bounded parser**

Implement one ESM executable that:

```js
const tokenPattern = /^restore_drill_[a-z0-9_]{1,96}$/;
const errorPattern = /^psql:[^\r\n]{1,4096}:[1-9][0-9]*: ERROR:\s{2}(restore_drill_[a-z0-9_]{1,96})$/;
```

Read the verifier with a bounded size, extract unique literals matching `RAISE EXCEPTION 'restore_drill_...'`, reject an empty/invalid allowlist, process no more than the configured input budget and 8 KiB per line, and write only the first token present in the allowlist, otherwise `unknown`.

- [ ] **Step 4: Verify GREEN**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: parser tests pass and no test output contains the injected secret or path.

### Task 2: Runner Wire-Up

**Files:**

- Modify: `deploy/scripts/restore-drill-runner.sh:13-17,410-424`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Write failing runner test**

Extend the runner harness so the psql stub writes a known `psql:... ERROR:  restore_drill_wrong_database` line to stderr and exits nonzero. Expect exactly:

```text
stage=verify result=failed code=verification_failed detail=restore_drill_wrong_database
```

Also assert parser failure and untrusted stderr yield `detail=unknown`.

- [ ] **Step 2: Verify RED**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: runner test fails because `detail` is absent.

- [ ] **Step 3: Implement runner pipeline**

Add the parser path constant and invoke:

```bash
detail="$({ PGPASSWORD="$POSTGRES_PASSWORD" psql ... --file "$VERIFIER_PATH" >/dev/null; } 2>&1 | node "$VERIFY_DIAGNOSTIC_PARSER" "$VERIFIER_PATH")"
```

Preserve `set -o pipefail`; validate the parser output against the token pattern, replace parser failures or malformed output with `unknown`, and emit no raw psql stderr.

- [ ] **Step 4: Verify GREEN**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: runner tests pass; successful verification remains `stage=verify result=success`.

### Task 3: Wrapper And Persistence Validation

**Files:**

- Modify: `deploy/scripts/run-restore-drill.sh:1207-1231,1317-1339,1901-1917`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Write failing wrapper tests**

Assert that a known verifier token persists, a syntactically valid token not found in `restore-drill-verify.sql` is rejected, and malformed suffixes or raw secret/path text never persist. Assert generic fallback contains `detail=unknown`.

- [ ] **Step 2: Verify RED**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: wrapper tests fail because the current diagnostic format lacks `detail`.

- [ ] **Step 3: Implement exact-line validation**

Add a helper that accepts only `restore_drill_[a-z0-9_]{1,96}` or `unknown`; for a token, verify membership by reading the trusted verifier source and matching the exact literal `RAISE EXCEPTION '<token>'`. Use this helper in parser output handling, wrapper parsing, and Node persistence; reject any newline or suffix. Replace all verify fallbacks with:

```text
stage=verify result=failed code=verification_failed detail=unknown
```

- [ ] **Step 4: Verify GREEN**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: wrapper and persistence tests pass with no secret or path in stdout, stderr, or persisted diagnostic.

### Task 4: Full Verification

**Files:**

- Verify only: modified files and current worktree

- [ ] **Step 1: Check syntax and focused tests**

Run: `bash -n deploy/scripts/restore-drill-runner.sh deploy/scripts/run-restore-drill.sh && node --check deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs && npm run test -- src/test/backupOpsScripts.test.ts`

- [ ] **Step 2: Run required repository checks**

Run in order: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.

- [ ] **Step 3: Inspect final diff**

Run: `git diff --check` and inspect `git diff` for only the intended additions. Do not commit and do not run a live restore drill.
