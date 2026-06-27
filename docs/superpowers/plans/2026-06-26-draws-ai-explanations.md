# Draws AI Explanations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dodać przepływ AI dla modułu `draws`: wyjaśnienia wyników, wyjaśnienia własnych zestawów oraz panel z historią i zgodą użytkownika.

**Architecture:** Jeden backendowy endpoint w `server/domains/draws/router.ts` waliduje zgodę, pobiera kontekst losowania lub zestawu, woła istniejący `ai-runtime` i zapisuje odpowiedź do `draw_ai_explanations`. Frontend dostaje wspólne hooki do generowania i czytania historii oraz osobną stronę `draws/ai` jako panel zgody i archiwum. Wyniki i generator tylko podpinają krótkie przyciski, żeby nie duplikować logiki promptów i zapisu.

**Tech Stack:** React, React Router, TypeScript, TanStack Query, Supabase RLS, Node API, Deno edge function `ai-runtime`, Vitest.

---

### Task 1: Backend AI endpoint i hooki

**Files:**

- Modify: `server/domains/draws/router.ts`
- Modify: `server/domains/draws/permissions.ts`
- Create: `src/features/domains/draws/ai.ts`
- Modify: `src/features/domains/draws/types.ts`
- Test: `src/test/server/drawsAiExplanations.test.ts`
- Test: `src/test/features/domains/draws/ai.test.tsx`

- [ ] **Step 1: Write the failing test**

```ts
it("posts a draw AI explanation with consent and stores history", async () => {
  // create req POST /api/draws/ai/explanations with draw_result_id and consent_given=true
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- src/test/server/drawsAiExplanations.test.ts src/test/features/domains/draws/ai.test.tsx`

- [ ] **Step 3: Write minimal implementation**

```ts
// server/domains/draws/router.ts
if (req.method === "POST" && route === "/ai/explanations") {
  await assertPermission(serviceClient, userId, "ai.runtime.invoke");
  await handleCreateDrawAiExplanation(req, res, runtimeConfig, serviceClient, userId);
  return true;
}
```

```ts
// src/features/domains/draws/ai.ts
export function useDrawAiConsent() {
  /* localStorage-backed consent flag */
}
export function useDrawAiExplanations(limit = 20) {
  /* select from draw_ai_explanations */
}
export function useCreateDrawAiExplanation() {
  /* POST /api/draws/ai/explanations */
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- src/test/server/drawsAiExplanations.test.ts src/test/features/domains/draws/ai.test.tsx`

### Task 2: Wyjaśnienia wyniku i zestawu

**Files:**

- Modify: `src/pages/draws/DrawsGameDetailsPage.tsx`
- Modify: `src/pages/draws/DrawsHistoryPage.tsx`
- Modify: `src/pages/draws/DrawsGeneratorPage.tsx`
- Modify: `src/pages/draws/DrawsTicketsPage.tsx`
- Test: `src/test/pages/draws/DrawsGameDetailsPage.test.tsx`
- Test: `src/test/pages/draws/DrawsHistoryPage.test.tsx`
- Test: `src/test/pages/draws/DrawsGeneratorPage.test.tsx`
- Test: `src/test/pages/draws/DrawsTicketsPage.test.tsx`

- [ ] **Step 1: Write the failing test**

```ts
it("creates an AI explanation for a draw result", async () => {
  // click button on result card, expect POST to /api/draws/ai/explanations
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- src/test/pages/draws/DrawsGameDetailsPage.test.tsx src/test/pages/draws/DrawsHistoryPage.test.tsx src/test/pages/draws/DrawsGeneratorPage.test.tsx src/test/pages/draws/DrawsTicketsPage.test.tsx`

- [ ] **Step 3: Write minimal implementation**

```tsx
<button onClick={() => mutate({ kind: "result", draw_result_id: result.id, game_id: game.id, consent_given: consent })}>
  Wyjaśnij AI
</button>
```

```tsx
<button
  onClick={() =>
    mutate({ kind: "generated_set", generated_set_id: set.id, game_id: set.game_id, consent_given: consent })
  }
>
  Wyjaśnij ten zestaw
</button>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- src/test/pages/draws/DrawsGameDetailsPage.test.tsx src/test/pages/draws/DrawsHistoryPage.test.tsx src/test/pages/draws/DrawsGeneratorPage.test.tsx src/test/pages/draws/DrawsTicketsPage.test.tsx`

### Task 3: Panel AI i routing

**Files:**

- Create: `src/pages/draws/DrawsAiPage.tsx`
- Modify: `src/App.tsx`
- Modify: `src/features/routing/app-route-config.ts`
- Modify: `src/pages/draws/DrawsDashboardPage.tsx`
- Modify: `src/components/user/UserSidebar.tsx`
- Test: `src/test/pages/draws/DrawsAiPage.test.tsx`
- Test: `src/test/routing/navigationVisibility.test.ts`
- Test: `src/test/components/user/UserSidebar.test.tsx`

- [ ] **Step 1: Write the failing test**

```ts
it("renders consent toggle and AI history list", () => {
  // render /draws/ai with mocked history rows
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- src/test/pages/draws/DrawsAiPage.test.tsx`

- [ ] **Step 3: Write minimal implementation**

```tsx
<Switch checked={consent} onCheckedChange={setConsent} />
<div>{history.map((row) => <Card key={row.id}>{row.explanation}</Card>)}</div>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- src/test/pages/draws/DrawsAiPage.test.tsx src/test/routing/navigationVisibility.test.ts src/test/components/user/UserSidebar.test.tsx`

### Task 4: Verification

**Files:**

- None

- [ ] **Step 1: Run typecheck**

Run: `npm run typecheck`

- [ ] **Step 2: Run focused tests**

Run: `npm run test -- src/test/server/drawsAiExplanations.test.ts src/test/features/domains/draws/ai.test.tsx src/test/pages/draws/DrawsAiPage.test.tsx src/test/pages/draws/DrawsGameDetailsPage.test.tsx src/test/pages/draws/DrawsHistoryPage.test.tsx src/test/pages/draws/DrawsGeneratorPage.test.tsx src/test/pages/draws/DrawsTicketsPage.test.tsx`

- [ ] **Step 3: Run build**

Run: `npm run build`
