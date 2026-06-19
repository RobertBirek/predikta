# AdminCore Remaining P2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox syntax.

**Goal:** Close all 7 remaining P2 audit items: container security, CI staging, route gating, and backend request hardening.

**Architecture:** Three independent slices: (1) container + CI config, (2) backend request/timeout/URL hardening, (3) route module gating inheritance.

---

## Task 1: Container Security + CI Staging (P2-04, P2-05)

**Files:**
- Modify: `Dockerfile.api`
- Modify: `Dockerfile.web`
- Modify: `deploy/compose.yaml`
- Modify: `.github/workflows/ci.yml`
- Modify: `playwright.config.ts`
- Create: `src/test/security/containerAndCiHardening.test.ts`

**Requirements:**
1. Dockerfile.api runtime stage: add `USER node`, set `WORKDIR /app` owned by node.
2. Dockerfile.web nginx runtime: already uses nginx:alpine (runs as nginx by default), verify no regressions.
3. compose.yaml admincore-api service: add `cap_drop: [ALL]`, `security_opt: ["no-new-privileges:true"]`, `user: "1000:1000"` (or node user).
4. compose.yaml admincore-web service: add `cap_drop: [ALL]`, `security_opt: ["no-new-privileges:true"]`.
5. CI: split E2E smoke job into staging (PRs) vs production (only on push to main, manual approval). Use `E2E_BASE_URL` env variable.
6. playwright.config.ts: remove hardcoded production default; require explicit `E2E_BASE_URL`.
7. Contract test verifying each change.

**Verification:**
- `npm run test -- src/test/security/containerAndCiHardening.test.ts`
- `npm run test && npm run typecheck`

**Commit:** `fix(security): harden containers and CI staging`

---

## Task 2: Backend Request Hardening (P2-07, P2-08, P2-09, P2-10)

**Files:**
- Modify: `server/migrations/service.ts`
- Modify: `server/backups/router.ts`
- Modify: `server/backups/command.ts`
- Modify: `server/backups/uploadLimits.ts`
- Modify: `server/payments/router.ts`
- Create: `src/test/security/backendRequestHardening.test.ts`

**Requirements:**
1. Migration URL safety (P2-07): in `resolveSupabaseEnv()`, validate the resolved `supabase_url` using `evaluateSupabaseUrlSafety()` from bootstrap (or a similar check). Reject loopback/private URLs unless an explicit dev flag is set.
2. Backup upload streaming (P2-08): in `backups/router.ts`, replace the in-memory `readRawBody` with streaming to a temp file, then pass the file path. Add a hard cap on upload size in `uploadLimits.ts` (e.g., `BACKUP_UPLOAD_HARD_LIMIT_BYTES`).
3. Backup command timeouts (P2-09): in `backups/command.ts`, add optional timeout parameter (default 5 minutes for tar, 30 minutes for pg operations). Kill process on timeout.
4. Stripe redirect headers (P2-10): in `payments/router.ts` `appBaseUrl()`, when `NODE_ENV=production`, require `APP_BASE_URL` env var and use it exclusively (ignore forwarded headers).
5. Contract test.

**Verification:**
- `npm run test -- src/test/security/backendRequestHardening.test.ts`
- `npm run test && npm run typecheck`

**Commit:** `fix(security): harden backend request handling`

---

## Task 3: Route Module Gating (P2-06)

**Files:**
- Modify: `src/features/routing/route-config.ts`
- Modify: `src/components/ProtectedRoute.tsx`
- Possibly: `src/test/routing/navigationVisibility.test.ts` (extend)
- Create: `src/test/security/routeModuleGating.test.ts` (if needed beyond existing tests)

**Requirements:**
1. route-config.ts: add `moduleKey: 'ai_admin'` to all AI child routes (paths `/admin/settings/ai/providers*`).
2. ProtectedRoute.tsx: when checking module state, walk up the route tree to find the nearest `moduleKey` if the matched route doesn't have one (prefix-based inheritance).
3. Add or extend test for disabled module child route blocking.

**Verification:**
- `npm run test -- src/test/security/routeModuleGating.test.ts` (or existing routing test)
- `npm run test && npm run typecheck`

**Commit:** `fix(routing): enforce module gating on child routes`

---

## Final Verification

- `npm run typecheck && npm run test`
- `git log --oneline -10`
- `git status --short`
