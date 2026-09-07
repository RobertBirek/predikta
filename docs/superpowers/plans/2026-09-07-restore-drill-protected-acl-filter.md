# Protected Restore ACL Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent a scratch restore from replaying dump ACL or default-ACL entries for protected Auth and Storage objects, then restore only minimal technical access through the trusted bootstrap.

**Architecture:** The TOC filter recognizes exact `ACL` and `DEFAULT ACL` grammar rather than matching loose substrings. It comments protected ACL entries out of the general pre-data list and rejects malformed or unknown protected entries; the runner no longer has a separate ACL replay phase. The existing trusted SQL bootstrap remains the sole grant source and verifier checks that the resulting technical ACLs are exact.

**Tech Stack:** Node.js ESM, Bash, PostgreSQL ACL catalog functions, Vitest.

**Scope of default ACLs:** This change only extends filtering for object `ACL` entries whose namespace header is exactly `auth` or `storage`. Global `DEFAULT ACL` entries, including entries with the `-` namespace marker, remain unchanged and require separate approval before any policy change.

---

### Task 1: Define Protected TOC Behavior

**Files:**

- Modify: `src/test/backupOpsScripts.test.ts`
- Modify: `deploy/scripts/lib/restore-drill-toc-filter.mjs`

- [x] **Step 1: Write the failing test**

Add TOC fixtures containing ACL and DEFAULT ACL entries for `auth`, `storage`, `auth.users`, `storage.buckets`, and `storage.objects`, granted to `PUBLIC`, application roles, and `authenticator`. Assert the general restore list comments every protected entry, preserves an unrelated `public` ACL, and rejects malformed protected entries.

- [x] **Step 2: Run the focused test to verify it fails**

Run: `npm run test -- src/test/backupOpsScripts.test.ts -t "filtruje ACL obiektów chronionych"`

Expected: FAIL because the existing filter only removes the GraphQL wrapper ACL.

- [x] **Step 3: Implement the minimal parser and filter**

In `restore-drill-toc-filter.mjs`, parse the TOC row fields after the archive ID; classify only exact `ACL` and `DEFAULT ACL` forms targeting the protected schemas or tables. Reject an unrecognized protected ACL/default-ACL row and comment recognized protected rows in the general list. Retain the strict GraphQL wrapper requirement and keep unrelated ACL rows unchanged.

- [x] **Step 4: Run the focused test to verify it passes**

Run: `npm run test -- src/test/backupOpsScripts.test.ts -t "filtruje ACL obiektów chronionych"`

Expected: PASS.

### Task 2: Limit the Dump ACL Restore Phase

**Files:**

- Modify: `src/test/backupOpsScripts.test.ts`
- Modify: `deploy/scripts/restore-drill-runner.sh`

- [x] **Step 1: Write the failing runner assertion**

Update the phase harness to assert the pre-data list excludes protected ACLs, while the dedicated ACL list contains only the strict GraphQL wrapper ACL. Assert the trusted technical ACL bootstrap remains after post-data.

- [x] **Step 2: Run the focused test to verify it fails**

Run: `npm run test -- src/test/backupOpsScripts.test.ts -t "odtwarza dump w fazach"`

Expected: FAIL because the runner still invokes the old filter mode and does not require the protected-ACL filter.

- [x] **Step 3: Implement the minimal phase change**

Use the protected-ACL filter mode for the pre-data list. Keep `TOC_ACL_LIST_PATH`, the strict GraphQL-only list, its private-file validation, and the standalone wrapper ACL restore phase. Keep the trusted technical ACL bootstrap after post-data.

- [x] **Step 4: Run the focused test to verify it passes**

Run: `npm run test -- src/test/backupOpsScripts.test.ts -t "odtwarza dump w fazach"`

Expected: PASS.

### Task 3: Verify Exact Bootstrap ACLs and Bundle Integrity

**Files:**

- Modify: `src/test/backupOpsScripts.test.ts`
- Modify: `deploy/scripts/lib/restore-drill-technical-acl-verify.sql`
- Modify: `deploy/scripts/lib/restore-drill-bundle.manifest.json`

- [x] **Step 1: Write the failing ACL verifier cases**

Extend the isolated PostgreSQL harness with grants to `PUBLIC`, `anon`, `authenticated`, `service_role`, and `authenticator` on every protected schema/table. Each case must fail before and after bootstrap, while the exact direct grants to the two technical roles remain accepted.

- [x] **Step 2: Run the focused test to verify it fails**

Run: `npm run test -- src/test/backupOpsScripts.test.ts -t "odrzuca role aplikacyjne w ACL restore drillu"`

Expected: FAIL for an uncovered grantee or inherited effective access.

- [x] **Step 3: Tighten only the shared ACL verifier as required**

Use catalog ACL expansion and effective privilege checks to reject each protected-object privilege outside the exact technical grant contract. Do not add roles, broad grants, or production access paths.

- [x] **Step 4: Regenerate the changed bundle hashes**

Calculate SHA-256 for each modified protected bundle file and replace only its corresponding `sha256` value in `restore-drill-bundle.manifest.json`.

- [x] **Step 5: Run focused verification**

Run: `npm run test -- src/test/backupOpsScripts.test.ts`

Expected: PASS, with behavioral Docker harness skipped only if no immutable local PostgreSQL image is configured.

### Task 4: Security Review and Full Verification

**Files:**

- Modify: all files from Tasks 1-3 only

- [x] **Step 1: Review the diff against restore boundaries**

Confirm the runner still uses `--no-owner`, never restores `roles.sql`, has no live database path, and receives no application secrets. Confirm no protected dump ACL is replayed and the bootstrap grants only `USAGE` plus `SELECT`, `INSERT`, `UPDATE`, and `DELETE` to the designated technical roles.

- [x] **Step 2: Run full repository gates**

Run: `npm run typecheck && npm run lint && npm run test && npm run build`

Expected: all commands exit 0; any skipped immutable-image test is reported as skipped, not passed through a mutable pull.

- [ ] **Step 3: Commit the verified change**

Run: `git add deploy/scripts/lib/restore-drill-toc-filter.mjs deploy/scripts/restore-drill-runner.sh deploy/scripts/lib/restore-drill-technical-acl-verify.sql deploy/scripts/lib/restore-drill-bundle.manifest.json src/test/backupOpsScripts.test.ts docs/superpowers/plans/2026-09-07-restore-drill-protected-acl-filter.md && git commit -m "fix(ops): filter protected restore ACLs"`
