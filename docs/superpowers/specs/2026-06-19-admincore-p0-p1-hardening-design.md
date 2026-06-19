# AdminCore P0/P1 Hardening Design

## Scope

This spec covers only the approved P0/P1 remediation work from the audit.

Included:
- landing runtime code execution removal,
- landing section visibility hardening,
- landing import/export hardening where it directly enables runtime JS execution,
- Supabase RLS fixes for public/content/admin automation tables with `USING (true)`,
- bootstrap setup hardening,
- webhook SSRF hardening,
- Buy Me a Coffee webhook signature hardening.

Excluded:
- WidgetLab syntax/build issues already present in the worktree,
- deploy/backup/restore hardening,
- CI/test debt and TypeScript coverage expansion,
- broader product refactors or UX redesign.

## Constraints

- Work inside `/opt/admincore/app` only.
- Do not revert or modify unrelated existing worktree changes.
- Keep changes minimal and aligned with existing patterns.
- Use three thematic commits:
  1. `fix(landing): remove dynamic code execution and tighten section visibility`
  2. `fix(db): restrict public RLS policies for landing and automation tables`
  3. `fix(security): harden bootstrap and webhook validation`

## Design

### 1. Landing hardening

Problem:
- `landing_sections.component_code` is executed in the browser through `new Function(...)`.
- Section visibility and password protection are enforced in the client after fetching full rows.
- Import/export can upsert raw `component_code` back into `landing_sections`.

Decision:
- Remove support for runtime execution of arbitrary section code from the frontend.
- Restrict runtime rendering to built-in section registry components only.
- Treat unknown or custom-code-only sections as unsupported and render a safe fallback in admin/public views.
- Stop sending or trusting client-side section password checks as a protection mechanism.

Implementation shape:
- Replace `dynamicComponent.tsx` runtime execution path with registry-only lookup.
- `renderSection()` returns built-in section components only.
- If a section references `component_code` or an unknown `section_type`, render a non-executable fallback block.
- `SectionRenderer` stops checking `password === section.password_hash` in the browser.
- Client-side filtering remains only as presentation logic; real protection must come from DB/RLS policies and query shape.
- `ExportImportPage` strips `component_code` from import payloads for `landing_sections` to prevent reintroducing runtime JS through admin import.

Tradeoff:
- Existing custom-code landing sections will stop rendering dynamically.
- This is intentional: secure degradation is preferred over continued arbitrary code execution.

### 2. Database / RLS hardening

Problem:
- Several migrations create `FOR ALL USING (true) WITH CHECK (true)` policies on tables that contain admin state, submissions, or outbound automation configuration.

Decision:
- Add a new hardening migration instead of editing history.
- Replace broad public/all-user policies with explicit policies split by public-read/public-insert/admin-manage intent.

Implementation shape:
- Drop unsafe policies on:
  - `contact_submissions`
  - `newsletter_subscribers`
  - `admin_notifications`
  - `custom_form_submissions`
  - `webhook_automations`
  - `webhook_automation_logs`
- Recreate policies so that:
  - public `INSERT` remains only where the product needs anonymous submissions,
  - public `SELECT` remains only for intentionally public content/config,
  - admin read/write requires authenticated admin permission checks using existing permission helpers/patterns in the schema,
  - no public write access exists for automation/admin tables.

Tradeoff:
- If some UI currently depends on over-broad reads, it may require permissioned access paths later.
- That is acceptable for this phase; security wins over accidental convenience.

### 3. Bootstrap and webhook security hardening

Problem:
- Bootstrap allows first-run setup without token when `BOOTSTRAP_SETUP_TOKEN` is absent.
- Webhook SSRF checks validate only the original URL string.
- Buy Me a Coffee webhooks can be unsigned when an env flag is enabled.

Decision:
- Fail closed in production-like environments.
- Tighten webhook delivery to reject redirect-based bypasses.
- Forbid unsigned BMC webhooks in production.

Implementation shape:
- Bootstrap:
  - if runtime config does not yet exist and `NODE_ENV=production`, missing `BOOTSTRAP_SETUP_TOKEN` causes setup requests to fail,
  - local/dev behavior remains unchanged unless explicitly production.
- Shared webhook dispatcher:
  - call `fetch(..., { redirect: "error" })` to block redirect chains to internal targets,
  - preserve existing textual URL safety checks.
- BMC webhook validation:
  - `BUYMEACOFFEE_ALLOW_UNSIGNED_WEBHOOKS=true` is honored only outside production,
  - production requires `BUYMEACOFFEE_WEBHOOK_SECRET`.

## Testing

Required verification after implementation:
- targeted tests for landing rendering/security behavior if needed,
- targeted tests for bootstrap and payment webhook guards if needed,
- `npm run typecheck`,
- `npm run test`.

Expected known limitation:
- `npm run lint` and `npm run build` may still fail because of unrelated WidgetLab syntax errors already present in the worktree. Those failures must be reported explicitly if they remain.

## Risks

- Disabling runtime custom sections may hide content that was previously rendered from DB code.
- Tightened RLS may expose latent frontend assumptions about over-broad reads.
- Production bootstrap lockout must not break documented local setup flow.

## Success Criteria

- No browser execution path remains for `landing_sections.component_code`.
- Unsafe public RLS policies are replaced with least-privilege policies.
- Production cannot be initialized without an explicit bootstrap setup token.
- Webhook dispatcher no longer follows redirects.
- Production BMC webhook processing cannot run unsigned.
