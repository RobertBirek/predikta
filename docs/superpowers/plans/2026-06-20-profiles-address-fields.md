# AdminCore `profiles.address_line_1` / `profiles.address_line_2` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split the profile address into `address_line_1` and `address_line_2` while keeping legacy `address` data intact.

**Architecture:** Add a non-destructive Supabase migration that introduces the new columns and backfills line 1 from the existing legacy field. Then update the profile form to read/write the new fields, keep the legacy column out of the UI, and refresh the local Supabase types and profile hook so the client stays aligned with the schema.

**Tech Stack:** TypeScript, React, Supabase SQL migration, Vitest.

---

## Task 1: Schema, Types, and Docs

**Files:**
- Create: `supabase/migrations/20260620200000_add_profiles_address_lines.sql`
- Modify: `src/integrations/supabase/types.ts`
- Modify: `src/hooks/useProfile.ts`
- Modify: `DB_SCHEMA.md`
- Modify: `TASKS.md`

- [ ] **Step 1: Write the migration and type changes**

```sql
alter table public.profiles
  add column if not exists address_line_1 text default '',
  add column if not exists address_line_2 text default '';

update public.profiles
set address_line_1 = coalesce(address, '')
where coalesce(address_line_1, '') = ''
  and coalesce(address, '') <> '';
```

```ts
// src/hooks/useProfile.ts
export type Profile = {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  avatar_url: string;
  phone: string;
  address: string;
  address_line_1: string;
  address_line_2: string;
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
  locale: 'pl' | 'en';
  account_status: 'active' | 'inactive' | 'suspended';
  onboarding_completed: boolean;
  last_login_at: string | null;
};
```

```ts
// src/integrations/supabase/types.ts
profiles: {
  Row: {
    address: string | null
    address_line_1: string | null
    address_line_2: string | null
    ...
  }
  Insert: {
    address?: string | null
    address_line_1?: string | null
    address_line_2?: string | null
    ...
  }
  Update: {
    address?: string | null
    address_line_1?: string | null
    address_line_2?: string | null
    ...
  }
}
```

- [ ] **Step 2: Update schema docs and backlog lists**

```md
// DB_SCHEMA.md
- `profiles.address_line_1 text default ''`
- `profiles.address_line_2 text default ''`

> ⚠️ Rozbieżność z `DOMAIN_MODEL.md`: brak pól `address_line_1/2`. Nazwa `theme_preference` zamiast `preferred_theme`. `account_status` jako `text` zamiast enum. Zamiast pojedynczego `address`/`city`/... mamy też dodatkowy zestaw `billing_*`.
```

```md
// TASKS.md
- [x] `profiles.address_line_1`, `address_line_2` — pola adresowe — już wdrożone
```

- [ ] **Step 3: Verify types compile**

Run: `npm run typecheck`
Expected: pass

## Task 2: Profile Form UI

**Files:**
- Modify: `src/pages/ProfilePage.tsx`
- Modify: `src/test/pages/ProfilePage.test.tsx`

- [ ] **Step 1: Add a failing test for the split address fields**

```ts
it('updates profile address lines from the profile form', async () => {
  render(<MemoryRouter><ProfilePage /></MemoryRouter>);

  fireEvent.change(screen.getByLabelText('Adres, linia 1'), { target: { value: 'ul. Kwiatowa 10' } });
  fireEvent.change(screen.getByLabelText('Adres, linia 2'), { target: { value: 'm. 4' } });
  fireEvent.click(screen.getByRole('button', { name: 'Zapisz dane' }));

  await waitFor(() => {
    expect(mockUseProfile().updateProfile).toHaveBeenCalledWith({
      address_line_1: 'ul. Kwiatowa 10',
      address_line_2: 'm. 4',
      first_name: 'Jan',
      last_name: 'Kowalski',
      phone: '',
      city: '',
      postal_code: '',
      country: '',
      company_name: '',
      tax_id: '',
      billing_address: '',
      billing_city: '',
      billing_postal_code: '',
      billing_country: '',
    });
  });
});
```

- [ ] **Step 2: Make the form use `address_line_1` and `address_line_2`**

```ts
const profileSchema = z.object({
  first_name: optionalText,
  last_name: optionalText,
  phone: optionalText,
  address_line_1: optionalText,
  address_line_2: optionalText,
  city: optionalText,
  postal_code: optionalText,
  country: optionalText,
  company_name: optionalText,
  tax_id: optionalText,
  billing_address: optionalText,
  billing_city: optionalText,
  billing_postal_code: optionalText,
  billing_country: optionalText,
});
```

```tsx
<FormField control={profileForm.control} name="address_line_1" render={({ field }) => (
  <FormItem><FormLabel>Adres, linia 1</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
)} />
<FormField control={profileForm.control} name="address_line_2" render={({ field }) => (
  <FormItem><FormLabel>Adres, linia 2</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
)} />
```

- [ ] **Step 3: Verify the focused UI test**

Run: `npm run test -- src/test/pages/ProfilePage.test.tsx`
Expected: pass

## Task 3: Final Verification

**Files:**
- Modify: none

- [ ] **Step 1: Run the full checks**

Run: `npm run typecheck && npm run test && npm run build && git diff --check`
Expected: all pass with no diff warnings

- [ ] **Step 2: Update the working branch status**

Run: `git status --short`
Expected: only the intended profile address files and docs are modified
