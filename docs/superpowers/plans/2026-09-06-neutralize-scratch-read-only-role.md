# Normalize Scratch Read-Only Role Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Normalize a pre-existing scratch `supabase_read_only_user` safely before the restore drill creates its isolated target database.

**Architecture:** Retain the fail-closed membership precheck, allowing only `pg_read_all_data` as a temporary upstream membership. Once it passes, force the exact no-login, non-privileged role attribute baseline, revoke that allowed membership, then verify both attributes and memberships are empty.

**Tech Stack:** Bash, PostgreSQL role DDL, Vitest script harness, SHA-256 bundle manifest.

---

### Task 1: Add Harness Regressions

**Files:**

- Modify: `src/test/backupOpsScripts.test.ts:2525-2710`
- Test: `src/test/backupOpsScripts.test.ts`

- [x] **Step 1: Model the normalizable upstream role state in the mock `psql` command**

```bash
normalizable) printf '%s\n' 'supabase_read_only_user|f|t|f|f|t|f|t|-1' ;;
```

- [x] **Step 2: Preserve the post-`ALTER ROLE` state in the mock**

```bash
*"ALTER ROLE supabase_read_only_user NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1; REVOKE pg_read_all_data FROM supabase_read_only_user;"*)
  : > "$PSQL_READ_ONLY_ROLE_NEUTRALIZED_FILE" ;;
```

- [x] **Step 3: Add a test run for the normalizable state and an explicit unsafe membership run**

```typescript
const normalizable = spawnSync("bash", [restoreDrillRunnerScript, "--prepare-db"], {
  encoding: "utf8",
  env: { ...environment, PSQL_READ_ONLY_ROLE_STATE: "normalizable" },
});
expect(normalizable.status, `${normalizable.stdout}${normalizable.stderr}`).toBe(0);

const unsafeMembership = spawnSync("bash", [restoreDrillRunnerScript, "--prepare-db"], {
  encoding: "utf8",
  env: { ...environment, PSQL_READ_ONLY_MEMBERSHIP_STATE: "unsafe" },
});
expect(unsafeMembership.stdout).toBe("stage=prepare result=failed code=read_only_role_membership_unsafe\n");
```

- [x] **Step 4: Run the focused test and confirm the new normalizable-state assertion fails before production code changes**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: the normalizable upstream state fails with `read_only_role_missing_or_unsafe`.

### Task 2: Normalize and Validate the Role

**Files:**

- Modify: `deploy/scripts/restore-drill-runner.sh:166-214`
- Test: `src/test/backupOpsScripts.test.ts`

- [x] **Step 1: Remove the strict attribute precheck before neutralization**

```bash
[ -n "$role_state" ] || fail prepare read_only_role_missing_or_unsafe
```

- [x] **Step 2: Always force the baseline and revoke the only temporarily allowed membership**

```bash
--command "ALTER ROLE supabase_read_only_user NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1; REVOKE pg_read_all_data FROM supabase_read_only_user;"
```

- [x] **Step 3: Keep the existing strict final role and zero-membership checks**

```bash
[ "$role_state" = "supabase_read_only_user|f|f|f|f|f|f|f|-1" ] || fail prepare read_only_role_state_unsafe
[ "$membership_state" = "0" ] || fail prepare read_only_role_state_unsafe
```

- [x] **Step 4: Run the focused test and confirm it passes**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: all tests in `backupOpsScripts.test.ts` pass.

### Task 3: Update the Bundle Manifest and Verify

**Files:**

- Modify: `deploy/scripts/lib/restore-drill-bundle.manifest.json:7`

- [x] **Step 1: Recalculate the runner hash**

Run: `sha256sum deploy/scripts/restore-drill-runner.sh`

Expected: one SHA-256 digest followed by `deploy/scripts/restore-drill-runner.sh`.

- [x] **Step 2: Replace only the runner digest in the manifest**

Copy the digest emitted by Step 1 into the `sha256` value of the manifest entry whose `path` is `deploy/scripts/restore-drill-runner.sh`; retain its existing `max_bytes` value of `65536`.

- [x] **Step 3: Run the required full quality gates**

Run: `npm run typecheck && npm run lint && npm run test && npm run build`

Expected: every command exits with status 0.

- [ ] **Step 4: Commit only the runner, manifest, harness regression, and implementation plan**

```bash
git add deploy/scripts/restore-drill-runner.sh deploy/scripts/lib/restore-drill-bundle.manifest.json src/test/backupOpsScripts.test.ts docs/superpowers/plans/2026-09-06-neutralize-scratch-read-only-role.md
git commit -m "fix(ops): normalize scratch read-only role"
```
