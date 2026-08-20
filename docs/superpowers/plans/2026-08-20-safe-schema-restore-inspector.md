# Safe Schema Restore Inspector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide an opt-in operational script that diagnoses the first `schema.sql` restore error from a verified encrypted S3 backup without disclosing backup contents or credentials.

**Architecture:** The script reuses the literal scratch-database and archive-verification helpers used by the restore drill. It captures all tool output privately, parses only the psql exit code, SQLSTATE, source line number, and SQL statement keyword, then removes the scratch database and temporary data on every exit path.

**Tech Stack:** Bash, Node.js crypto helpers, OpenSSL, tar, PostgreSQL `psql`, Vitest.

---

### Task 1: Specify the safe command contract with failing tests

**Files:**

- Modify: `src/test/backupOpsScripts.test.ts`
- Test: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Write failing tests for the confirmation and literal scratch guards**

```ts
expect(source).toContain('"${1:-}" != "--confirm-scratch"');
expect(source).toContain("DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);");
expect(source).toContain("CREATE DATABASE predikta_restore_drill;");
```

- [ ] **Step 2: Run the focused test to verify it fails**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: FAIL because the inspector script does not exist.

- [ ] **Step 3: Write a failing fixture test for a verbose psql failure containing a secret**

```ts
expect(result.stdout).toBe("psql_exit=3 sqlstate=3F000 line=17 statement_kind=ALTER\n");
expect(result.stdout).not.toContain(secret);
expect(result.stdout).not.toContain(sourceLine);
```

- [ ] **Step 4: Run the focused test to verify it fails**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: FAIL because no inspector output parser exists.

### Task 2: Implement the isolated schema inspector

**Files:**

- Create: `deploy/scripts/inspect-restore-schema-failure.sh`
- Reuse: `deploy/scripts/lib/restore-drill-guards.sh`

- [ ] **Step 1: Require exact confirmation and verify all required executables**

```bash
if [ "${1:-}" != "--confirm-scratch" ] || [ "$#" -ne 1 ]; then
  printf '%s\n' 'usage: inspect-restore-schema-failure.sh --confirm-scratch' >&2
  exit 2
fi
restore_drill_assert_database "$RESTORE_DRILL_DATABASE"
```

- [ ] **Step 2: Download, decrypt, and authenticate the archive with output redirected to private temporary files**

```bash
node "$SCRIPT_DIR/s3-backup-sync.mjs" --download "$archive_key" --out "$encrypted_archive" >"$tool_log" 2>&1
restore_drill_validate_signature "$restore_dir" "$BACKUP_VERIFICATION_KEY" >"$tool_log" 2>&1
restore_drill_validate_restore_payload "$restore_dir" >"$tool_log" 2>&1
```

- [ ] **Step 3: Recreate only the literal scratch database through separate psql invocations**

```bash
psql_admin -c 'DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);' >"$tool_log" 2>&1
psql_admin -c 'CREATE DATABASE predikta_restore_drill;' >"$tool_log" 2>&1
```

- [ ] **Step 4: Execute schema with strict psql error behavior and emit redacted diagnostics only**

```bash
psql_scratch -v ON_ERROR_STOP=1 -v VERBOSITY=verbose < "$restore_dir/schema.sql" >"$tool_log" 2>"$psql_stderr" || psql_exit=$?
printf 'psql_exit=%s sqlstate=%s line=%s statement_kind=%s\n' "$psql_exit" "$sqlstate" "$psql_line" "$statement_kind"
```

- [ ] **Step 5: Guarantee cleanup in an EXIT trap**

```bash
trap cleanup EXIT
cleanup() {
  psql_admin -c 'DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);' >/dev/null 2>&1 || true
  rm -rf -- "$tmp_dir"
}
```

### Task 3: Verify and commit

**Files:**

- Create: `deploy/scripts/inspect-restore-schema-failure.sh`
- Modify: `src/test/backupOpsScripts.test.ts`

- [ ] **Step 1: Run the focused test**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: PASS.

- [ ] **Step 2: Run the repository verification sequence**

Run: `npm run typecheck && npm run lint && npm run test && npm run build`

Expected: every command exits with code 0.

- [ ] **Step 3: Inspect and commit only the intended files**

```bash
git status --short
```
