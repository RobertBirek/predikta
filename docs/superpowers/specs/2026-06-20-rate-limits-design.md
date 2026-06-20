# Rate Limits Design

## Scope

This spec covers the first real rate-limiting slice for AdminCore:

- add a shared `rate_limits` table,
- enforce rate limits on both auth-facing flows and admin/API mutations,
- proxy auth-sensitive flows through the backend so limits are authoritative,
- keep the implementation small enough to be reused by later abuse-prevention work.

Included flows:

- login,
- register,
- forgot password,
- admin-users mutations,
- security/admin settings mutations,
- API key mutations.

Out of scope:

- advanced distributed rate limiting,
- per-user billing quota tracking,
- UI dashboards for rate-limit analytics,
- websocket/stream throttling.

## Decision

Use one shared backend-backed rate limit system:

- store counters in a dedicated `rate_limits` table,
- expose a single `public.claim_rate_limit(...)` RPC as the source of truth,
- route auth-sensitive client flows through backend endpoints so they are not bypassed by direct Supabase Auth calls,
- call the same RPC from Node API routes and Supabase Edge Functions.

This is the safest option because the project already uses backend wrappers for privileged actions, and the requested scope explicitly includes both auth-facing flows and admin/API mutations.

## Design

### Data Model

Create `public.rate_limits` with these fields:

- `id uuid pk`,
- `bucket text not null`,
- `key text not null`,
- `window_start timestamptz not null`,
- `count integer not null default 0`,
- `created_at timestamptz not null default now()`,
- `updated_at timestamptz not null default now()`.

The `bucket` names the protection surface, for example `auth.login`, `auth.register`, `auth.forgot_password`, `admin.users`, `admin.groups`, `api.keys`. The `key` is the actor identifier used for the bucket, typically a normalized IP address plus, when available, a user id or request-scoped identity.

The helper should use a fixed time window per bucket and reject requests once the count reaches the configured ceiling inside that window.

### Enforcement Helper

Add a single SQL RPC, `public.claim_rate_limit`, that:

- accepts `bucket`, `key`, `window_seconds`, and `max_requests`,
- resolves the current window start on the server,
- inserts or updates the matching row atomically,
- returns whether the request is allowed and, if not, how long to wait.

Node API routes and Supabase Edge Functions should wrap this RPC in tiny local helpers, but the rate-limit decision itself must live in the database so both runtimes behave identically.

### Auth Flows

Move auth-sensitive client actions through backend endpoints:

- `POST /api/auth/login`
- `POST /api/auth/register`
- `POST /api/auth/forgot-password`

These endpoints should:

- apply the relevant rate limit bucket before calling Supabase Auth,
- perform the existing auth action server-side,
- return the same high-level success/error shape the UI needs.

The frontend should call these endpoints instead of direct `supabase.auth.*` for the covered flows.

### Admin/API Mutations

Add rate limiting to the existing trusted write paths:

- `supabase/functions/admin-users`,
- `server/security/router.ts`,
- `server/api-keys/router.ts`.

The limiter should run before the mutation work starts, and the bucket should reflect the operation type rather than only the endpoint path.

Recommended initial ceilings:

- login: `5 / 10 min` per IP,
- register: `3 / hour` per IP,
- forgot password: `3 / hour` per IP,
- admin mutating actions: `30 / minute` per actor,
- API key changes: `20 / minute` per actor.

### Error Handling

When a limit is exceeded, the helper should return a structured failure with:

- a stable code such as `rate_limit_exceeded`,
- a human-readable message,
- a retry-after hint in seconds.

For auth endpoints, the backend should map this into the same error shape the existing auth pages already render; for admin/API routes, it should surface the existing API error wrapper style.

The UI should show the existing notification pattern for auth forms, while API/admin callers should surface the returned error cleanly.

### Testing

Add focused tests for:

- the rate-limit helper’s window/count behavior,
- the auth proxy endpoints rejecting repeated attempts,
- one admin mutation path using the limiter,
- one Edge Function path using the limiter,
- schema contract coverage for the new `rate_limits` table.

## Risks

- Moving auth flows through backend endpoints adds surface area and can expose serialization mistakes if the request/response shape drifts.
- A single shared limiter can accidentally over-block if bucket keys are too coarse.
- In-memory rate limiting would not survive restarts or multi-instance deployment, so the table-backed approach must be used consistently.

## Success Criteria

- `rate_limits` exists in the DB and is documented.
- Login, registration, and password reset are rate-limited through backend endpoints.
- Admin and API mutation paths also consult the shared limiter.
- Repeated abuse returns a clean `429`-style failure with a retry hint.
- Tests, typecheck, and build remain green.
