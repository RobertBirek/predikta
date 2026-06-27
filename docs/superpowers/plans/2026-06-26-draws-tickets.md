# Moje Kupony Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dodać osobny widok „Moje kupony” dla zapisanych zestawów wygenerowanych w module `draws`, z możliwością otwarcia zestawu w generatorze, zapisania go w dzienniku i trwałego usunięcia.

**Architecture:** Widok korzysta wyłącznie z istniejącej tabeli `generated_sets` i hooków React Query, bez nowej warstwy backendu. Routing trafia do user area `draws`, a generator dostaje query params do odtworzenia zestawu. Usuwanie odbywa się przez istniejący client-side dostęp do RLS, z dialogiem potwierdzenia.

**Tech Stack:** React, React Router, TypeScript, TanStack Query, Supabase RLS, shadcn/ui dialog, Vitest, Testing Library.

---

### Task 1: Hook i model dla kuponów

**Files:**

- Modify: `src/features/domains/draws/hooks.ts`
- Modify: `src/features/domains/draws/types.ts`
- Test: `src/test/features/domains/draws/hooks.test.tsx`

- [ ] **Step 1: Write the failing test**

```ts
it("deletes a generated set and invalidates the list", async () => {
  // mock supabase.from('generated_sets').delete().eq(...)
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- src/test/features/domains/draws/hooks.test.tsx`

- [ ] **Step 3: Write minimal implementation**

```ts
export function useDeleteGeneratedSet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase.from("generated_sets" as any) as any).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["draws", "generated_sets"] }),
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- src/test/features/domains/draws/hooks.test.tsx`

### Task 2: Strona „Moje kupony”

**Files:**

- Create: `src/pages/draws/DrawsTicketsPage.tsx`
- Modify: `src/App.tsx`
- Modify: `src/features/routing/app-route-config.ts`
- Modify: `src/pages/draws/DrawsDashboardPage.tsx`

- [ ] **Step 1: Write the failing test**

```ts
it("renders generated sets and opens them in generator", () => {
  // render page with mocked useGeneratedSets
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- src/test/pages/draws/DrawsTicketsPage.test.tsx`

- [ ] **Step 3: Write minimal implementation**

```tsx
const { data: tickets } = useGeneratedSets(50);
// list rows, buttons: "Użyj w generatorze", "Zapisz w dzienniku", delete
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- src/test/pages/draws/DrawsTicketsPage.test.tsx src/test/routing/navigationVisibility.test.ts`

### Task 3: Routing i sidebar

**Files:**

- Modify: `src/features/routing/app-route-config.ts`
- Modify: `src/components/user/UserSidebar.tsx`
- Modify: `src/App.tsx`
- Test: `src/test/routing/navigationVisibility.test.ts`
- Test: `src/test/components/user/UserSidebar.test.tsx`

- [ ] **Step 1: Write the failing test**

```ts
expect(getRoutesForUserArea(ctx, "draws").map((r) => r.path)).toContain("/draws/tickets");
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- src/test/routing/navigationVisibility.test.ts src/test/components/user/UserSidebar.test.tsx`

- [ ] **Step 3: Write minimal implementation**

```ts
{ path: "/draws/tickets", label: "Moje kupony", ... }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- src/test/routing/navigationVisibility.test.ts src/test/components/user/UserSidebar.test.tsx`

### Task 4: Generator entrypoints

**Files:**

- Modify: `src/pages/draws/DrawsGeneratorPage.tsx`
- Test: `src/test/pages/draws/DrawsTicketsPage.test.tsx`

- [ ] **Step 1: Write the failing test**

```ts
expect(mockNavigate).toHaveBeenCalledWith("/draws/generator?game_id=...&numbers=...&special=...");
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- src/test/pages/draws/DrawsTicketsPage.test.tsx`

- [ ] **Step 3: Write minimal implementation**

```ts
const [searchParams] = useSearchParams();
// initialize gameId/main/special from query params
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run typecheck && npm run test -- src/test/pages/draws/DrawsTicketsPage.test.tsx`

### Task 5: Verification

**Files:**

- None

- [ ] **Step 1: Run typecheck**

Run: `npm run typecheck`

- [ ] **Step 2: Run focused tests**

Run: `npm run test -- src/test/pages/draws/DrawsTicketsPage.test.tsx src/test/features/domains/draws/hooks.test.tsx src/test/routing/navigationVisibility.test.ts src/test/components/user/UserSidebar.test.tsx`

- [ ] **Step 3: Run build**

Run: `npm run build`
