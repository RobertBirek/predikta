# AdminCore `rate_limits` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a shared database-backed rate-limiting system and enforce it on auth-facing flows plus trusted admin/API mutations.

**Architecture:** Store counters in a single `rate_limits` table and make `public.claim_rate_limit(...)` the authoritative decision point. Wrap that RPC with tiny helpers in Node and Edge runtimes, proxy auth-sensitive client actions through backend endpoints, and reuse the same limiter for admin-users, security, and API-key mutations.

**Tech Stack:** TypeScript, React, Node HTTP routers, Supabase SQL/RPC, Supabase Edge Functions, Vitest.

---

## Task 1: DB Contract and Shared RPC

**Files:**
- Create: `supabase/migrations/20260620205000_add_rate_limits.sql`
- Modify: `src/integrations/supabase/types.ts`
- Modify: `DB_SCHEMA.md`
- Modify: `TASKS.md`

- [ ] **Step 1: Write the failing contract test for the migration**

```ts
it('T-16: rate_limits ma tabele i RPC claim_rate_limit', () => {
  const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/20260620205000_add_rate_limits.sql');
  const sql = readFileSync(sqlPath, 'utf8');

  expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.rate_limits');
  expect(sql).toContain('bucket text not null');
  expect(sql).toContain('window_start timestamptz not null');
  expect(sql).toContain('count integer not null default 0');
  expect(sql).toContain('CREATE OR REPLACE FUNCTION public.claim_rate_limit');
  expect(sql).toContain('max_requests');
  expect(sql).toContain('window_seconds');
});
```

- [ ] **Step 2: Run the targeted test and confirm it fails because the migration does not exist yet**

Run: `npm run test -- src/test/security/p0Security.test.ts`
Expected: FAIL with missing `20260620205000_add_rate_limits.sql` or missing assertions.

- [ ] **Step 3: Implement the migration and type contract**

```sql
CREATE TABLE IF NOT EXISTS public.rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket text NOT NULL,
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bucket, key, window_start)
);

CREATE OR REPLACE FUNCTION public.claim_rate_limit(
  _bucket text,
  _key text,
  _window_seconds integer,
  _max_requests integer
)
RETURNS TABLE(allowed boolean, retry_after_seconds integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  window_start_ts timestamptz;
  next_count integer;
BEGIN
  window_start_ts := to_timestamp(floor(extract(epoch from now()) / _window_seconds) * _window_seconds);

  INSERT INTO public.rate_limits(bucket, key, window_start, count)
  VALUES (_bucket, _key, window_start_ts, 1)
  ON CONFLICT (bucket, key, window_start)
  DO UPDATE SET count = public.rate_limits.count + 1, updated_at = now()
  RETURNING public.rate_limits.count INTO next_count;

  IF next_count <= _max_requests THEN
    RETURN QUERY SELECT true, 0;
  ELSE
    RETURN QUERY SELECT false, _window_seconds - EXTRACT(EPOCH FROM (now() - window_start_ts))::integer;
  END IF;
END;
$$;
```

```ts
// src/integrations/supabase/types.ts
Functions: {
  claim_rate_limit: {
    Args: {
      _bucket: string;
      _key: string;
      _max_requests: number;
      _window_seconds: number;
    };
    Returns: { allowed: boolean; retry_after_seconds: number }[];
  }
}
```

- [ ] **Step 4: Update schema docs and backlog tracking**

```md
// DB_SCHEMA.md
### rate_limits
- id uuid pk
- bucket text not null
- key text not null
- window_start timestamptz not null
- count integer not null default 0
- created_at timestamptz default now() not null
- updated_at timestamptz default now() not null
```

```md
// TASKS.md
- [x] `rate_limits` — już wdrożone
```

- [ ] **Step 5: Verify the contract and types**

Run: `npm run test -- src/test/security/p0Security.test.ts && npm run typecheck`
Expected: both pass.

## Task 2: Shared Backend Limiter + Auth Proxy

**Files:**
- Create: `server/lib/rateLimit.ts`
- Create: `server/auth/router.ts`
- Modify: `server/api/router.ts`
- Create: `src/lib/authApi.ts`
- Modify: `src/pages/LoginPage.tsx`
- Modify: `src/pages/RegisterPage.tsx`
- Modify: `src/pages/ForgotPasswordPage.tsx`
- Modify: `src/features/landing/sections/LoginFormSection.tsx`

- [ ] **Step 1: Write the failing test for the auth backend route**

```ts
it('returns 429 when login is over the limit', async () => {
  const req = createJsonRequest('POST', '/api/auth/login', { email: 'jan@example.com', password: 'secret' });
  const res = createMockResponse();

  await handleAuthApiRequest(req, res);

  expect(res.statusCode).toBe(429);
  expect(JSON.parse(res.body)).toMatchObject({ code: 'rate_limit_exceeded' });
});
```

- [ ] **Step 2: Run it and confirm the route does not exist yet**

Run: `npm run test -- src/test/server/authRateLimit.test.ts`
Expected: FAIL because `server/auth/router.ts` or `handleAuthApiRequest` is missing.

- [ ] **Step 3: Add the backend limiter and auth proxy endpoints**

```ts
// server/lib/rateLimit.ts
export async function claimRateLimit(input: {
  bucket: string;
  key: string;
  windowSeconds: number;
  maxRequests: number;
}): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const { data, error } = await supabase.rpc('claim_rate_limit' as never, {
    _bucket: input.bucket,
    _key: input.key,
    _window_seconds: input.windowSeconds,
    _max_requests: input.maxRequests,
  } as never);
  if (error) throw error;
  return data?.[0] ?? { allowed: true, retryAfterSeconds: 0 };
}
```

```ts
// server/auth/router.ts
if (req.method === 'POST' && path === '/api/auth/login') {
  const body = await readLimitedJsonBody(req);
  const limit = await claimRateLimit({ bucket: 'auth.login', key: getRateLimitKey(req), windowSeconds: 600, maxRequests: 5 });
  if (!limit.allowed) return writeRateLimitResponse(res, limit.retryAfterSeconds);
  const result = await authService.login(body.email, body.password);
  writeJson(res, 200, result);
}
```

```ts
// src/lib/authApi.ts
export async function loginViaApi(input: { email: string; password: string }) {
  const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  return res.json();
}
```

```tsx
// LoginPage.tsx
const result = await loginViaApi({ email: values.email, password: values.password });
```

- [ ] **Step 4: Run the auth route test and the updated auth page tests**

Run: `npm run test -- src/test/server/authRateLimit.test.ts src/test/auth/googleOAuth.test.ts src/test/pages/ProfilePage.test.tsx`
Expected: auth route test passes; existing auth tests remain green.

- [ ] **Step 5: Verify the backend proxy path**

Run: `npm run typecheck`
Expected: pass.

## Task 3: Admin and Edge Function Enforcement

**Files:**
- Modify: `supabase/functions/admin-users/index.ts`
- Create: `supabase/functions/_shared/rateLimit.ts`
- Modify: `server/security/router.ts`
- Modify: `server/api-keys/router.ts`
- Modify: `src/pages/admin/AdminUsersPage.tsx` only if the UI needs to surface 429 text differently
- Create: `src/test/supabase/rateLimitHelper.test.ts`

- [ ] **Step 1: Write the failing test for the shared Edge helper**

```ts
it('builds the correct rate-limit RPC payload', async () => {
  await claimRateLimit({ bucket: 'admin.users', key: 'ip:127.0.0.1', windowSeconds: 60, maxRequests: 30 });
  expect(mockRpc).toHaveBeenCalledWith('claim_rate_limit', expect.objectContaining({
    _bucket: 'admin.users',
    _key: 'ip:127.0.0.1',
    _window_seconds: 60,
    _max_requests: 30,
  }));
});
```

- [ ] **Step 2: Run it and confirm the helper is missing**

Run: `npm run test -- src/test/supabase/rateLimitHelper.test.ts`
Expected: FAIL because `supabase/functions/_shared/rateLimit.ts` is not present yet.

- [ ] **Step 3: Add the Edge/shared limiter and wire admin/security/api-key routes**

```ts
// supabase/functions/_shared/rateLimit.ts
export async function claimRateLimit(input: { bucket: string; key: string; windowSeconds: number; maxRequests: number }) {
  const { data, error } = await adminClient.rpc('claim_rate_limit' as never, { ... } as never);
  if (error) throw error;
  return data?.[0] ?? { allowed: true, retry_after_seconds: 0 };
}
```

```ts
// supabase/functions/admin-users/index.ts
const limit = await claimRateLimit({ bucket: 'admin.users', key: `${caller.id}:${requestIp ?? 'unknown'}`, windowSeconds: 60, maxRequests: 30 });
if (!limit.allowed) throw new AppError('rate_limit_exceeded', 'Zbyt wiele prób. Spróbuj ponownie później.', 429);
```

```ts
// server/security/router.ts and server/api-keys/router.ts
const limit = await claimRateLimit({ bucket: 'admin.security', key: auth.userId, windowSeconds: 60, maxRequests: 20 });
if (!limit.allowed) throw new ApiError(429, 'rate_limit_exceeded', 'Zbyt wiele prób. Spróbuj ponownie później.');
```

- [ ] **Step 4: Run the focused helper/admin/security tests**

Run: `npm run test -- src/test/supabase/rateLimitHelper.test.ts src/test/pages/admin/AdminGroupsPage.test.tsx src/test/security/p0Security.test.ts`
Expected: pass.

- [ ] **Step 5: Verify the end-to-end build**

Run: `npm run build`
Expected: pass.

## Task 4: Final Verification

**Files:**
- Modify: none

- [ ] **Step 1: Run the full suite**

Run: `npm run typecheck && npm run test && npm run build && git diff --check`
Expected: all pass with no diff warnings.

- [ ] **Step 2: Check the working tree**

Run: `git status --short`
Expected: only the intended rate-limit files, docs, and tests are modified.
