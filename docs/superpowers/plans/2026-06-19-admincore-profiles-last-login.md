# AdminCore `profiles.last_login_at` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record the last successful login time for each profile on every `SIGNED_IN` event.

**Architecture:** Add a backend-only Supabase RPC that updates `profiles.last_login_at` for the authenticated user, then call it from `AuthContext` as a fire-and-forget side effect on login. Keep the change narrow: one migration, one small client helper, one auth wiring change, and focused tests.

**Tech Stack:** TypeScript, React, Supabase RPC, SQL migration, Vitest.

---

## Task 1: Schema, Generated Types, and Docs

**Files:**
- Create: `supabase/migrations/20260619211000_add_profiles_last_login_at.sql`
- Modify: `src/integrations/supabase/types.ts`
- Modify: `src/hooks/useProfile.ts`
- Modify: `DB_SCHEMA.md`
- Modify: `TASKS.md`

**Requirements:**
1. Add `profiles.last_login_at timestamptz null`.
2. Create `public.mark_profile_last_login()` as a `SECURITY DEFINER` function that updates only the authenticated user’s profile row and is a no-op when no session user exists.
3. Grant execute to authenticated users.
4. Add `last_login_at` to the `profiles.Row`, `Insert`, and `Update` shapes in `src/integrations/supabase/types.ts`.
5. Add `mark_profile_last_login` to the `Functions` block in `src/integrations/supabase/types.ts` so the helper stays type-aligned with the RPC.
6. Add `last_login_at` to the local `Profile` type in `src/hooks/useProfile.ts` so the client-side profile shape stays aligned with the row returned by `select('*')`.
7. Narrow `updateProfile()` so it does not accept `last_login_at` as an editable field.
8. Update `DB_SCHEMA.md` so the `profiles` section includes `last_login_at` and the discrepancy note no longer lists it as missing.
9. Mark the `TASKS.md` backlog item for `profiles.last_login_at` as done after the code lands.

**Types shape:**
```ts
Functions: {
  mark_profile_last_login: { Args: never; Returns: void }
}
```

**Migration shape:**
```sql
alter table public.profiles
  add column if not exists last_login_at timestamptz;

create or replace function public.mark_profile_last_login()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;

  update public.profiles
    set last_login_at = now()
    where user_id = auth.uid();
end;
$$;

grant execute on function public.mark_profile_last_login() to authenticated;
```

**Profile shape:**
```ts
export type Profile = {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  avatar_url: string;
  phone: string;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  company_name: string;
  tax_id: string;
  billing_address: string;
  billing_city: string;
  billing_postal_code: string;
  billing_country: string;
  theme_preference: 'light' | 'dark' | 'system';
  account_status: 'active' | 'inactive' | 'suspended';
  onboarding_completed: boolean;
  last_login_at: string | null;
};

type ProfileUpdate = Partial<Omit<Profile, 'id' | 'user_id' | 'last_login_at'>>;

const updateProfile = async (updates: ProfileUpdate) => {
  if (!user) return;
  const { error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('user_id', user.id);
  if (!error) await fetchProfile();
  return { error };
};
```

**Verification:**
- Run `npm run typecheck` after the types change lands.
- Confirm `DB_SCHEMA.md` and `TASKS.md` match the implemented field name exactly.

---

## Task 2: Auth Wiring

**Files:**
- Create: `src/lib/profileLastLogin.ts`
- Modify: `src/contexts/AuthContext.tsx`

**Requirements:**
1. Add a tiny helper that calls `supabase.rpc('mark_profile_last_login')` and throws on RPC error, matching the existing `logAuditEvent` style.
2. In `AuthContext`, call the helper only when `event === 'SIGNED_IN'`, `session?.user` exists, and `loggedLoginRef.current` is still false.
3. Keep the update fire-and-forget so login flow is never blocked.
4. Preserve the existing audit logging and sign-out reset behavior.

**Helper shape:**
```ts
import { supabase } from '@/integrations/supabase/client';

export async function markProfileLastLogin() {
  const { error } = await supabase.rpc('mark_profile_last_login' as never);
  if (error) {
    throw error;
  }
}
```

**AuthContext shape:**
```ts
if (event === 'SIGNED_IN' && session?.user && !loggedLoginRef.current) {
  loggedLoginRef.current = true;
  void markProfileLastLogin().catch(() => {});
  setTimeout(async () => {
    try {
      await logAuditEvent({
        action: 'user.login',
        entityType: 'user',
        entityId: session.user.id,
        details: { method: 'password' },
      });
    } catch {
      // Audit failure must not block auth state flow.
    }
  }, 0);
}
```

**Verification:**
- Manual inspection only at this step; the behavioral proof comes from the tests in Task 3.

---

## Task 3: Tests and Final Verification

**Files:**
- Create: `src/test/lib/profileLastLogin.test.ts`
- Create: `src/test/contexts/AuthContext.test.tsx`

**Requirements:**
1. Add a helper-level test that verifies `markProfileLastLogin()` calls `rpc('mark_profile_last_login')`.
2. Add an auth-context test that captures the `onAuthStateChange` callback, triggers `SIGNED_IN`, and asserts the helper is called exactly once.
3. Add a second auth-context assertion that `SIGNED_OUT` does not trigger the helper.
4. Keep the tests isolated with local mocks for `supabase.auth.onAuthStateChange`, `supabase.auth.getSession`, `supabase.rpc`, `markProfileLastLogin`, and `logAuditEvent`.

**Helper test shape:**
```ts
import { describe, expect, it, vi } from 'vitest';
import { markProfileLastLogin } from '@/lib/profileLastLogin';

const mockRpc = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

describe('markProfileLastLogin', () => {
  it('calls the profile login RPC', async () => {
    mockRpc.mockResolvedValue({ error: null });

    await markProfileLastLogin();

    expect(mockRpc).toHaveBeenCalledWith('mark_profile_last_login');
  });
});
```

**AuthContext test shape:**
```tsx
import { createElement } from 'react';
import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/contexts/AuthContext';

const mockGetSession = vi.fn();
const mockMarkProfileLastLogin = vi.fn();
const mockLogAuditEvent = vi.fn();
let authCallback: ((event: string, session: { user?: { id: string } } | null) => void) | undefined;

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: typeof authCallback) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      getSession: (...args: unknown[]) => mockGetSession(...args),
    },
  },
}));

vi.mock('@/lib/profileLastLogin', () => ({
  markProfileLastLogin: (...args: unknown[]) => mockMarkProfileLastLogin(...args),
}));

vi.mock('@/lib/auditLog', () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

describe('AuthProvider', () => {
  it('calls markProfileLastLogin on SIGNED_IN', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockMarkProfileLastLogin.mockResolvedValue(undefined);
    mockLogAuditEvent.mockResolvedValue(undefined);

    render(createElement(AuthProvider, null, createElement('div')));

    await act(async () => {
      authCallback?.('SIGNED_IN', { user: { id: 'user-1' } });
    });

    expect(mockMarkProfileLastLogin).toHaveBeenCalledTimes(1);
  });

  it('does not call markProfileLastLogin on SIGNED_OUT', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });

    render(createElement(AuthProvider, null, createElement('div')));

    await act(async () => {
      authCallback?.('SIGNED_OUT', null);
    });

    expect(mockMarkProfileLastLogin).not.toHaveBeenCalled();
  });
});
```

**Verification:**
- Run `npm run test -- src/test/lib/profileLastLogin.test.ts src/test/contexts/AuthContext.test.tsx`.
- Run `npm run typecheck`.
- Run `npm run test`.
- Run `npm run build`.

**Commit:** `feat(auth): track profile last login time`

---

## Final Verification

- `npm run typecheck`
- `npm run test`
- `npm run build`
- `git status --short`
