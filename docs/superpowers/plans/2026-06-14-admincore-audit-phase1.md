# AdminCore Audit Phase 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all critical security issues and medium-severity code quality/documentation problems identified in the audit, without refactoring large components.

**Architecture:** 15 tasks across 3 categories — Security (4), Code Quality (6), Documentation (5). All changes are independent and can run in parallel within categories. Verify with `typecheck → lint → test → build` after all tasks.

**Tech Stack:** TypeScript, Node.js, React, Tailwind CSS, Docker Compose, Nginx, Supabase

---

### Task 1: Filter env vars exposed to Edge Functions

**Files:**
- Modify: `deploy/supabase/functions/main/index.ts:85-105`

**Goal:** Replace `Deno.env.toObject()` with a per-function env whitelist so Edge Functions don't receive `SERVICE_ROLE_KEY`, `JWT_SECRET`, and all API keys.

- [ ] **Step 1: Define per-function env requirements and add env filter**

Replace lines 85-105 in `deploy/supabase/functions/main/index.ts`:

```typescript
const FUNCTION_ENV_KEYS: Record<string, string[]> = {
  "admin-users": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "VAULT_ENC_KEY", "ENVIRONMENT"],
  "ai-providers": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GOOGLE_AI_API_KEY", "AZURE_OPENAI_API_KEY", "AZURE_OPENAI_ENDPOINT", "VAULT_ENC_KEY", "ENVIRONMENT"],
  "ai-runtime": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VAULT_ENC_KEY", "ENVIRONMENT"],
  "branding-themes": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ENVIRONMENT"],
  "db-management": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VAULT_ENC_KEY", "ENVIRONMENT"],
  "dispatch-webhook": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "WEBHOOK_HMAC_SECRET", "ENVIRONMENT"],
  "module-notify": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "ENVIRONMENT"],
  "process-email-outbox": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "ENVIRONMENT"],
  "support-notify": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "ENVIRONMENT"],
  "survey-notify": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "ENVIRONMENT"],
  "test-smtp": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ENVIRONMENT"],
  "widgetlab-assets": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "WIDGETLAB_API_URL", "WIDGETLAB_ADMINCORE_TOKEN", "ENVIRONMENT"],
};
```

Replace the existing env vars assignment block:

```typescript
const allEnv = Deno.env.toObject();
const funcName = url.pathname.split("/").filter(Boolean).join("-") || "unknown";
const allowedKeys = FUNCTION_ENV_KEYS[funcName] ?? [];
if (allowedKeys.length === 0) {
  console.warn(`No env key whitelist defined for function: ${funcName}`);
}
const envVars = allowedKeys.map((key) => [key, allEnv[key] ?? ""] as [string, string]);
```

- [ ] **Step 2: Verify syntax — manual review since deno check may not be in PATH**

- [ ] **Step 3: Commit**

```bash
git add deploy/supabase/functions/main/index.ts
git commit -m "fix(security): whitelist env vars per edge function instead of exposing all"
```

---

### Task 2: Switch CSP from Report-Only to enforced mode

**Files:**
- Modify: `deploy/nginx/default.conf:28-50`

**Goal:** Change `Content-Security-Policy-Report-Only` to `Content-Security-Policy` to actually block XSS.

- [ ] **Step 1: Update CSP header in Nginx config**

In `deploy/nginx/default.conf`, find all `add_header Content-Security-Policy-Report-Only` and `add_header Content-Security-Policy` lines and replace the whole CSP block

- [ ] **Step 2: Commit**

```bash
git add deploy/nginx/default.conf
git commit -m "fix(security): switch CSP from Report-Only to enforced mode"
```

---

### Task 3: Raise PostgreSQL log level from fatal to warning

**Files:**
- Modify: `deploy/compose.yaml` (line ~337)

**Goal:** PostgreSQL should log warnings and errors, not just fatal.

- [ ] **Step 1: Change log level**

In `deploy/compose.yaml`, change `log_min_messages=fatal` to `log_min_messages=warning`.

- [ ] **Step 2: Commit**

```bash
git add deploy/compose.yaml
git commit -m "fix(security): raise PostgreSQL log_min_messages from fatal to warning"
```

---

### Task 4: Replace hardcoded realtime encryption key with generated secret

**Files:**
- Modify: `deploy/compose.yaml` (line ~215)
- Modify: `deploy/scripts/generate-secrets.sh`
- Modify: `deploy/.env.example`

**Goal:** Generate `REALTIME_ENC_KEY` in `generate-secrets.sh` and reference it via env var instead of hardcoding `supabaserealtime`.

- [ ] **Step 1: Add REALTIME_ENC_KEY placeholder to env files**

- [ ] **Step 2: Add generation to generate-secrets.sh**

- [ ] **Step 3: Use env var in compose.yaml (`${REALTIME_ENC_KEY:-supabaserealtime}`)**

- [ ] **Step 4: Commit**

```bash
git add deploy/.env.example deploy/scripts/generate-secrets.sh deploy/compose.yaml
git commit -m "fix(security): generate REALTIME_ENC_KEY via generate-secrets.sh instead of hardcoding"
```

---

### Task 5: Enable `rules-of-hooks` in ESLint

**Files:**
- Modify: `eslint.config.js`

**Goal:** Re-enable the critical React hooks rules checker.

- [ ] **Step 1: Remove `"react-hooks/rules-of-hooks": "off"` from eslint.config.js**

- [ ] **Step 2: Run `npm run lint` to check for violations**

- [ ] **Step 3: Commit**

```bash
git add eslint.config.js
git commit -m "fix(lint): re-enable react-hooks/rules-of-hooks ESLint rule"
```

---

### Task 6: Update ESLint temporary comment with timeline reference

**Files:**
- Modify: `eslint.config.js`

**Goal:** Replace the vague "Tymczasowe zlagodzenie" comment with a concrete tracking reference.

- [ ] **Step 1: Update the comment block**

Change the comment to reference Phase 2 refactoring.

- [ ] **Step 2: Commit**

```bash
git add eslint.config.js
git commit -m "docs(lint): add concrete timeline comment for relaxed ESLint rules"
```

---

### Task 7: Remove duplicate `use-toast.ts` from hooks/

**Files:**
- Delete: `src/hooks/use-toast.ts`
- Check: any imports pointing to `@/hooks/use-toast`

**Goal:** Eliminate the duplicate — the shadcn/ui version in `components/ui/use-toast.ts` is the canonical one.

- [ ] **Step 1: Check for imports of the hooks version (`grep -r "@/hooks/use-toast" src/`)**

- [ ] **Step 2: Delete the file or fix imports**

- [ ] **Step 3: Run `npm run typecheck`**

- [ ] **Step 4: Commit**

```bash
git add src/hooks/use-toast.ts
git commit -m "chore: remove duplicate use-toast.ts from hooks/"
```

---

### Task 8: Add error logging in silent catch blocks

**Files:**
- Modify: `server/migrations/router.ts:144-146`
- Modify: `server/backups/service.ts:1359-1361`
- Modify: `server/backups/service.ts:1432-1434`
- Modify: `server/backups/service.ts:1445-1447`

**Goal:** Every silent catch block should at minimum log the error.

- [ ] **Step 1: Add `console.error` in migrations/router.ts catch**

- [ ] **Step 2: Add `console.error` in backups/service.ts catch block 1 (cleanup)**

- [ ] **Step 3: Add `console.error` in backups/service.ts catch block 2 (restore job status)**

- [ ] **Step 4: Add `console.error` in backups/service.ts catch block 3 (audit log)**

- [ ] **Step 5: Run `npm run typecheck`**

- [ ] **Step 6: Commit**

```bash
git add server/migrations/router.ts server/backups/service.ts
git commit -m "fix(server): add console.error in all silent catch blocks"
```

---

### Task 9: Remove empty hooks/ directories

**Files:**
- Delete: `src/features/analytics/hooks/`
- Delete: `src/features/contact/hooks/`
- Delete: `src/features/menu/hooks/`
- Delete: `src/features/newsletter/hooks/`
- Delete: `src/features/seo/hooks/`

**Goal:** Remove 5 empty placeholder directories.

- [ ] **Step 1: Verify directories are empty**

- [ ] **Step 2: Remove them (`rmdir`)**

- [ ] **Step 3: Commit**

```bash
git add src/features/analytics/hooks/ src/features/contact/hooks/ src/features/menu/hooks/ src/features/newsletter/hooks/ src/features/seo/hooks/
git commit -m "chore: remove empty placeholder hooks/ directories"
```

---

### Task 10: Clean up stale tailwind.config.ts content paths

**Files:**
- Modify: `tailwind.config.ts`

**Goal:** Remove non-existent `./pages/` and `./app/` paths from the content array.

- [ ] **Step 1: Remove stale paths from content array**

- [ ] **Step 2: Run `npm run build` to verify**

- [ ] **Step 3: Commit**

```bash
git add tailwind.config.ts
git commit -m "chore: remove stale tailwind content paths for non-existent dirs"
```

---

### Task 11: Update PRD.md to reflect actual MVP scope

**Files:**
- Modify: `PRD.md`

**Goal:** Move billing, public API from "Poza MVP / Nie robimy teraz" to "W MVP (zrealizowane)".

- [ ] **Step 1: Update "Poza MVP" section for billing/public API**

- [ ] **Step 2: Add realized items to the MVP section**

- [ ] **Step 3: Commit**

```bash
git add PRD.md
git commit -m "docs: update PRD.md scope to reflect actually implemented features"
```

---

### Task 12: Fix DB_SCHEMA.md self-contradiction about `get_smtp_password_for_runtime()`

**Files:**
- Modify: `DB_SCHEMA.md` (line ~332)

**Goal:** Remove the stale note that claims the function is not registered (it is — per line 583).

- [ ] **Step 1: Update the stale SMTP note**

- [ ] **Step 2: Commit**

```bash
git add DB_SCHEMA.md
git commit -m "docs: fix stale SMTP vault function note in DB_SCHEMA.md"
```

---

### Task 13: Update SKILLS.md — billing is now implemented

**Files:**
- Modify: `SKILLS.md`

**Goal:** Move billing from "post-MVP skills" to "critical for MVP".

- [ ] **Step 1: Move billing entry to implemented section**

- [ ] **Step 2: Commit**

```bash
git add SKILLS.md
git commit -m "docs: move billing from post-MVP to implemented skills in SKILLS.md"
```

---

### Task 14: Fix CHANGELOG.md misleading react-swc entry

**Files:**
- Modify: `CHANGELOG.md`

**Goal:** Remove or correct the entry about `@vitejs/plugin-react-swc` (project uses `@vitejs/plugin-react`).

- [ ] **Step 1: Fix/remove the react-swc entry**

- [ ] **Step 2: Commit**

```bash
git add CHANGELOG.md
git commit -m "docs: remove irrelevant react-swc known gap from CHANGELOG"
```

---

### Task 15: Add backlog from DB_SCHEMA.md to TASKS.md

**Files:**
- Modify: `TASKS.md`

**Goal:** Append the ~20 unresolved schema items from DB_SCHEMA.md's "Backlog zmian schematu" as a new section.

- [ ] **Step 1: Append backlog section**

- [ ] **Step 2: Commit**

```bash
git add TASKS.md
git commit -m "docs: add DB_SCHEMA.md backlog items to TASKS.md for tracking"
```

---

## Verification (final task)

After all 15 tasks complete:

- [ ] **Step 1: Typecheck** — `npm run typecheck` → PASS
- [ ] **Step 2: Lint** — `npm run lint` → PASS
- [ ] **Step 3: Tests** — `npm run test` → PASS
- [ ] **Step 4: Build** — `npm run build` → PASS
