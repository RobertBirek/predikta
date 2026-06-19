# AdminCore P0/P1 Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the confirmed P0/P1 security gaps in landing rendering, public RLS, bootstrap setup, and webhook validation without touching unrelated WidgetLab worktree changes.

**Architecture:** The implementation is split into three independent slices that match the approved commit strategy: frontend landing hardening, database/RLS hardening, and backend/webhook hardening. Each slice starts with focused failing tests or contract assertions, applies the smallest viable code or SQL change, then reruns targeted verification before the thematic commit.

**Tech Stack:** React, TypeScript, Vite, Vitest, Supabase SQL migrations, Supabase Edge Functions, Node HTTP API

---

## File Map

- Modify: `src/features/landing/utils/dynamicComponent.tsx`
  - Remove browser execution of arbitrary `component_code`.
- Modify: `src/features/landing/components/SectionRenderer.tsx`
  - Remove client-side password gate as a protection boundary and keep only safe rendering paths.
- Modify: `src/pages/admin/ExportImportPage.tsx`
  - Strip unsafe landing section fields from import.
- Create: `src/test/landing/landingSecurity.test.tsx`
  - Frontend regression tests for safe landing rendering/import behavior.

- Create: `supabase/migrations/20260619120000_harden_public_landing_and_automation_rls.sql`
  - Drop unsafe `USING (true)` policies and recreate least-privilege policies.
- Create: `src/test/security/landingRlsHardening.test.ts`
  - Contract tests asserting the new migration removes unsafe public access.

- Modify: `server/bootstrap/router.ts`
  - Fail closed for first-run setup in production without setup token.
- Modify: `server/payments/router.ts`
  - Forbid unsigned Buy Me a Coffee webhooks in production.
- Modify: `supabase/functions/_shared/dispatchWebhook.ts`
  - Reject redirect-based SSRF bypasses.
- Modify: `src/test/bootstrapService.test.ts`
  - Extend service/bootstrap coverage only if useful helper extraction is needed.
- Create: `src/test/security/bootstrapAndWebhookHardening.test.ts`
  - Contract tests for bootstrap/token rules, BMC signature rules, and redirect blocking.

## Task 1: Harden Landing Rendering And Import

**Files:**
- Modify: `src/features/landing/utils/dynamicComponent.tsx`
- Modify: `src/features/landing/components/SectionRenderer.tsx`
- Modify: `src/pages/admin/ExportImportPage.tsx`
- Create: `src/test/landing/landingSecurity.test.tsx`

- [ ] **Step 1: Write the failing landing security tests**

Create `src/test/landing/landingSecurity.test.tsx` with these tests:

```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { renderSection } from "@/features/landing/utils/dynamicComponent";
import SectionRenderer from "@/features/landing/components/SectionRenderer";

vi.mock("@/features/section-analytics/api", () => ({
  trackSectionEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        limit: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null }),
        }),
      })),
    })),
  },
}));

describe("landing security hardening", () => {
  it("returns null for runtime component_code sections", () => {
    const result = renderSection({
      id: "sec-1",
      page: "home",
      section_type: "custom-runtime",
      sort_order: 0,
      is_published: true,
      content: {},
      component_code: "return React.createElement('div', null, 'unsafe');",
      component_fields: null,
      custom_css: null,
      auth_visibility: "all",
      publish_at: null,
      translations: {},
      animation: "",
      animation_delay: 0,
      password_hash: "",
      created_at: "2026-06-19T00:00:00.000Z",
      updated_at: "2026-06-19T00:00:00.000Z",
    });

    expect(result).toBeNull();
  });

  it("does not render password unlock UI for protected sections", () => {
    render(
      <SectionRenderer
        sections={[
          {
            id: "sec-2",
            page: "home",
            section_type: "hero",
            sort_order: 0,
            is_published: true,
            content: { title: "Hidden" },
            component_code: null,
            component_fields: null,
            custom_css: null,
            auth_visibility: "all",
            publish_at: null,
            translations: {},
            animation: "",
            animation_delay: 0,
            password_hash: "secret",
            created_at: "2026-06-19T00:00:00.000Z",
            updated_at: "2026-06-19T00:00:00.000Z",
          },
        ]}
      />,
    );

    expect(screen.queryByText("Ta sekcja jest chroniona")).toBeNull();
  });
});
```

- [ ] **Step 2: Run the targeted landing tests and confirm failure**

Run: `npm run test -- src/test/landing/landingSecurity.test.tsx`

Expected:
- `returns null for runtime component_code sections` fails because `renderSection()` still builds a dynamic component.
- `does not render password unlock UI for protected sections` fails because the password gate still renders.

- [ ] **Step 3: Remove runtime code execution from landing sections**

Update `src/features/landing/utils/dynamicComponent.tsx` to remove `new Function(...)` and keep only registry-backed rendering:

```tsx
import { getSectionType } from "../registry";
import type { LandingSectionRow } from "../types";

export function getSectionComponent(section: LandingSectionRow) {
  if (section.component_code) {
    return null;
  }

  const builtIn = getSectionType(section.section_type);
  if (builtIn) return builtIn.component;

  return null;
}

export function renderSection(section: LandingSectionRow, className?: string) {
  const Component = getSectionComponent(section);
  if (!Component) return null;
  return <Component key={section.id} content={section.content} className={className} />;
}
```

- [ ] **Step 4: Remove the client-side password unlock gate**

Update `src/features/landing/components/SectionRenderer.tsx` so the password protection block is removed and protected rows simply do not render:

```tsx
function SectionRendererInner({ sections }: { sections: LandingSectionRow[] }) {
  const [adInterval, setAdInterval] = useState(0);

  useEffect(() => {
    supabase.from("ad_settings" as never).select("landing_injection_interval").limit(1).maybeSingle().then((res: any) => {
      if (res.data?.landing_injection_interval) setAdInterval(res.data.landing_injection_interval);
    });
  }, []);

  const filtered = useMemo(() => {
    return sections.filter((s) => !s.password_hash);
  }, [sections]);

  // existing ad injection logic stays unchanged
}

function SectionRendererItem({ section }: { section: LandingSectionRow }) {
  // remove password state and unlock UI entirely
  return (
    <div
      ref={ref}
      className={classes}
      style={{ animationDelay: `${section.animation_delay || 0}ms`, animationFillMode: "both" }}
    >
      {sectionData.custom_css && <style>{sectionData.custom_css}</style>}
      {renderSection(sectionData)}
    </div>
  );
}
```

- [ ] **Step 5: Strip unsafe landing fields during import**

Update `src/pages/admin/ExportImportPage.tsx` so `landing_sections` import sanitizes each row before `upsert`:

```tsx
const sanitizeImportedLandingSection = (row: Record<string, unknown>) => {
  const { component_code: _componentCode, password_hash: _passwordHash, ...safeRow } = row;
  return safeRow;
};

if (data.landing_sections?.length) {
  await supabase
    .from("landing_sections")
    .upsert(data.landing_sections.map((row) => sanitizeImportedLandingSection(row as Record<string, unknown>)));
}
```

- [ ] **Step 6: Re-run the targeted landing tests and the full test suite**

Run:
- `npm run test -- src/test/landing/landingSecurity.test.tsx`
- `npm run test`

Expected:
- new landing security tests pass,
- existing suite remains green.

- [ ] **Step 7: Commit the landing hardening slice**

Run:

```bash
git add src/features/landing/utils/dynamicComponent.tsx src/features/landing/components/SectionRenderer.tsx src/pages/admin/ExportImportPage.tsx src/test/landing/landingSecurity.test.tsx
git commit -m "fix(landing): remove dynamic code execution and tighten section visibility"
```

## Task 2: Replace Unsafe Public RLS Policies

**Files:**
- Create: `supabase/migrations/20260619120000_harden_public_landing_and_automation_rls.sql`
- Create: `src/test/security/landingRlsHardening.test.ts`

- [ ] **Step 1: Write the failing migration contract test**

Create `src/test/security/landingRlsHardening.test.ts`:

```ts
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("landing/admin automation RLS hardening", () => {
  it("drops unsafe all-user policies and recreates least-privilege replacements", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260619120000_harden_public_landing_and_automation_rls.sql"),
      "utf8",
    );

    expect(sql).toContain('DROP POLICY IF EXISTS "contact_submissions_all_admin"');
    expect(sql).toContain('DROP POLICY IF EXISTS "newsletter_subscribers_all_admin"');
    expect(sql).toContain('DROP POLICY IF EXISTS "admin_notifications_all"');
    expect(sql).toContain('DROP POLICY IF EXISTS "custom_form_submissions_all_admin"');
    expect(sql).toContain('DROP POLICY IF EXISTS "webhook_automations_all_admin"');
    expect(sql).toContain('DROP POLICY IF EXISTS "webhook_automation_logs_all_admin"');

    expect(sql).toContain("TO authenticated");
    expect(sql).toContain("public.has_permission(auth.uid()")
  });
});
```

- [ ] **Step 2: Run the targeted RLS test and confirm failure**

Run: `npm run test -- src/test/security/landingRlsHardening.test.ts`

Expected:
- failure because the new migration file does not exist yet.

- [ ] **Step 3: Add the hardening migration**

Create `supabase/migrations/20260619120000_harden_public_landing_and_automation_rls.sql` with least-privilege policy replacements:

```sql
drop policy if exists "contact_submissions_all_admin" on public.contact_submissions;
drop policy if exists "newsletter_subscribers_all_admin" on public.newsletter_subscribers;
drop policy if exists "admin_notifications_all" on public.admin_notifications;
drop policy if exists "custom_form_submissions_all_admin" on public.custom_form_submissions;
drop policy if exists "webhook_automations_all_admin" on public.webhook_automations;
drop policy if exists "webhook_automation_logs_all_admin" on public.webhook_automation_logs;

create policy "contact_submissions_admin_manage"
  on public.contact_submissions
  for all
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "newsletter_subscribers_admin_manage"
  on public.newsletter_subscribers
  for all
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "admin_notifications_admin_manage"
  on public.admin_notifications
  for all
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "custom_form_submissions_admin_manage"
  on public.custom_form_submissions
  for all
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "webhook_automations_admin_manage"
  on public.webhook_automations
  for all
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));

create policy "webhook_automation_logs_admin_manage"
  on public.webhook_automation_logs
  for all
  to authenticated
  using (public.has_permission(auth.uid(), 'settings.read'))
  with check (public.has_permission(auth.uid(), 'settings.read'));
```

If `settings.read` is not the correct existing permission helper target for one of these tables, replace it with the closest already-shipped admin permission used by the surrounding feature. Do not introduce a new permission in this slice.

- [ ] **Step 4: Re-run the targeted RLS test**

Run: `npm run test -- src/test/security/landingRlsHardening.test.ts`

Expected:
- PASS, confirming the unsafe broad policies are replaced by authenticated permissioned policies.

- [ ] **Step 5: Run the full test suite**

Run: `npm run test`

Expected:
- PASS, `43+` test files green including the new RLS contract test.

- [ ] **Step 6: Commit the database hardening slice**

Run:

```bash
git add supabase/migrations/20260619120000_harden_public_landing_and_automation_rls.sql src/test/security/landingRlsHardening.test.ts
git commit -m "fix(db): restrict public RLS policies for landing and automation tables"
```

## Task 3: Harden Bootstrap And Webhook Validation

**Files:**
- Modify: `server/bootstrap/router.ts`
- Modify: `server/payments/router.ts`
- Modify: `supabase/functions/_shared/dispatchWebhook.ts`
- Create: `src/test/security/bootstrapAndWebhookHardening.test.ts`

- [ ] **Step 1: Write the failing backend hardening tests**

Create `src/test/security/bootstrapAndWebhookHardening.test.ts`:

```ts
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("bootstrap and webhook hardening contracts", () => {
  it("requires an explicit setup token in production bootstrap flow", () => {
    const src = readFileSync(path.resolve(process.cwd(), "server/bootstrap/router.ts"), "utf8");

    expect(src).toContain("NODE_ENV");
    expect(src).toContain("BOOTSTRAP_SETUP_TOKEN");
    expect(src).not.toContain("if (!expected) return true;");
  });

  it("forbids unsigned BMC webhooks in production", () => {
    const src = readFileSync(path.resolve(process.cwd(), "server/payments/router.ts"), "utf8");

    expect(src).toContain("BUYMEACOFFEE_ALLOW_UNSIGNED_WEBHOOKS");
    expect(src).toContain("NODE_ENV");
    expect(src).toContain("bmc_signature_secret_missing");
  });

  it("blocks redirect-following in webhook dispatch", () => {
    const src = readFileSync(path.resolve(process.cwd(), "supabase/functions/_shared/dispatchWebhook.ts"), "utf8");

    expect(src).toContain('redirect: "error"');
  });
});
```

- [ ] **Step 2: Run the targeted backend hardening tests and confirm failure**

Run: `npm run test -- src/test/security/bootstrapAndWebhookHardening.test.ts`

Expected:
- bootstrap contract fails because `if (!expected) return true;` still exists,
- dispatch contract fails because fetch does not yet set `redirect: "error"`.

- [ ] **Step 3: Fail closed for production bootstrap without setup token**

Update `server/bootstrap/router.ts` to replace `hasValidSetupToken()` with production-aware logic:

```ts
function hasValidSetupToken(req: IncomingMessage): boolean {
  const expected = process.env.BOOTSTRAP_SETUP_TOKEN?.trim();
  const isProduction = process.env.NODE_ENV === "production";

  if (!expected) {
    return !isProduction;
  }

  const suppliedHeader = req.headers["x-admincore-setup-token"];
  const supplied = (Array.isArray(suppliedHeader) ? suppliedHeader[0] : suppliedHeader)?.trim() ?? "";
  if (!supplied) return false;

  const expectedBuffer = Buffer.from(expected, "utf8");
  const suppliedBuffer = Buffer.from(supplied, "utf8");
  return expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer);
}
```

- [ ] **Step 4: Forbid unsigned Buy Me a Coffee webhooks in production**

Update `server/payments/router.ts`:

```ts
function verifyBuyMeACoffeeSignature(rawBody: Buffer, req: IncomingMessage): void {
  const secret = process.env.BUYMEACOFFEE_WEBHOOK_SECRET?.trim();
  const allowUnsignedDev = process.env.BUYMEACOFFEE_ALLOW_UNSIGNED_WEBHOOKS === "true";
  const isProduction = process.env.NODE_ENV === "production";

  if (!secret) {
    if (allowUnsignedDev && !isProduction) return;
    throw new ApiError(503, "bmc_signature_secret_missing", "Brak konfiguracji sekretu webhooka Buy Me a Coffee.");
  }

  // existing signature verification stays unchanged
}
```

- [ ] **Step 5: Block redirect-based SSRF bypasses in webhook delivery**

Update `supabase/functions/_shared/dispatchWebhook.ts` fetch call:

```ts
const response = await fetch(input.webhook.url, {
  method: "POST",
  headers,
  body,
  signal: controller.signal,
  redirect: "error",
});
```

- [ ] **Step 6: Add or extend a runtime test for redirect blocking**

Append this case to `src/test/webhooks/dispatchIntegration.test.ts` if a runtime assertion is needed beyond the contract test:

```ts
it("passes redirect:error to fetch during webhook dispatch", async () => {
  const { client } = createMockAdminClient();
  const captured: RequestInit[] = [];

  fetchMock.mockImplementation(async (_url, init) => {
    captured.push(init as RequestInit);
    return new Response("ok", { status: 200 });
  });

  await dispatchToWebhook({
    supabaseAdmin: client,
    webhook: makeWebhook(),
    event: "user.created",
    payload: {},
    functionStartedAt: Date.now(),
  });

  expect(captured[0].redirect).toBe("error");
});
```

- [ ] **Step 7: Re-run targeted backend/webhook tests and the full suite**

Run:
- `npm run test -- src/test/security/bootstrapAndWebhookHardening.test.ts`
- `npm run test -- src/test/webhooks/dispatchIntegration.test.ts`
- `npm run test`
- `npm run typecheck`

Expected:
- new security contract tests pass,
- webhook integration tests still pass,
- full suite passes,
- typecheck passes.

- [ ] **Step 8: Commit the backend security slice**

Run:

```bash
git add server/bootstrap/router.ts server/payments/router.ts supabase/functions/_shared/dispatchWebhook.ts src/test/security/bootstrapAndWebhookHardening.test.ts src/test/webhooks/dispatchIntegration.test.ts
git commit -m "fix(security): harden bootstrap and webhook validation"
```

## Final Verification

- [ ] **Step 1: Review commit list and working tree**

Run:
- `git status --short`
- `git log --oneline -3`

Expected:
- only the approved three commits are new,
- unrelated WidgetLab changes remain untouched.

- [ ] **Step 2: Run final verification commands**

Run:
- `npm run typecheck`
- `npm run test`
- `npm run lint`
- `npm run build`

Expected:
- `typecheck`: PASS
- `test`: PASS
- `lint`: may still FAIL on unrelated WidgetLab syntax issues already present in the worktree
- `build`: may still FAIL on unrelated WidgetLab syntax issues already present in the worktree

- [ ] **Step 3: Report residual risk honestly**

If `lint` or `build` still fail, report them explicitly as pre-existing or out-of-scope blockers tied to `src/hooks/useWidgetLab.ts` and `src/components/widget-lab/CatalogSection.tsx`. Do not claim release readiness unless those failures are resolved.
