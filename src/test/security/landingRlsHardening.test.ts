import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/20260619120000_harden_public_landing_and_automation_rls.sql",
);

function loadSql(): string {
  return readFileSync(MIGRATION_PATH, "utf8");
}

const PERMISSION_GATE = "public.has_permission(auth.uid(), 'settings.read')";
const TO_AUTHENTICATED = "to authenticated";

/** Tables that must retain public SELECT (readable by anon) */
const PUBLIC_SELECT_TABLES = [
  "contact_submissions",
  "newsletter_subscribers",
];

/** Tables that must retain public INSERT (submissions from anon) */
const PUBLIC_INSERT_TABLES = [
  "contact_submissions",
  "newsletter_subscribers",
];

/** Tables gated to admin-only (no anon access at all) */
const ADMIN_ONLY_TABLES = [
  "admin_notifications",
  "webhook_automations",
  "webhook_automation_logs",
];

/** All 6 tables covered by this migration */
const ALL_TABLES = [
  "contact_submissions",
  "newsletter_subscribers",
  "admin_notifications",
  "custom_form_submissions",
  "webhook_automations",
  "webhook_automation_logs",
];

const UNSAFE_POLICIES_TO_DROP = [
  "contact_submissions_all_admin",
  "newsletter_subscribers_all_admin",
  "admin_notifications_all",
  "custom_form_submissions_all_admin",
  "webhook_automations_select",
  "webhook_automations_all_admin",
  "webhook_automation_logs_select",
  "webhook_automation_logs_all_admin",
];

describe("Landing RLS hardening migration contract", () => {
  const sql = loadSql();

  // ─── Unsafe policy removals ────────────────────────────────────────────

  it("drops all unsafe FOR ALL / public-select policies", () => {
    for (const policyName of UNSAFE_POLICIES_TO_DROP) {
      expect(sql).toContain(`drop policy if exists "${policyName}"`);
    }
  });

  // ─── Admin-gated policies (TO authenticated) ───────────────────────────

  it("creates TO authenticated policies for every affected table", () => {
    for (const table of ALL_TABLES) {
      const tablePolicies = [...sql.matchAll(
        new RegExp(`create policy "[^"]+"\\s+on ${table}\\s+for`, "gi"),
      )];
      const authPolicies = [...sql.matchAll(
        new RegExp(
          `create policy "[^"]+"\\s+on ${table}\\s+for \\w+\\s+${TO_AUTHENTICATED}\\s+using \\(${escapeRegex(PERMISSION_GATE)}\\)`,
          "gi",
        ),
      )];
      const authCheckPolicies = [...sql.matchAll(
        new RegExp(
          `create policy "[^"]+"\\s+on ${table}\\s+for \\w+\\s+${TO_AUTHENTICATED}\\s+using \\(${escapeRegex(PERMISSION_GATE)}\\)\\s+with check \\(${escapeRegex(PERMISSION_GATE)}\\)`,
          "gi",
        ),
      )];

      expect(
        tablePolicies.length,
        `Table ${table} should have at least one policy`,
      ).toBeGreaterThanOrEqual(1);

      expect(
        authPolicies.length + authCheckPolicies.length,
        `Table ${table} should have at least one admin policy gated by has_permission`,
      ).toBeGreaterThanOrEqual(1);
    }
  });

  // ─── Public SELECT preservation ────────────────────────────────────────

  it("preserves public SELECT on contact_submissions and newsletter_subscribers", () => {
    for (const table of PUBLIC_SELECT_TABLES) {
      expect(sql).toMatch(
        new RegExp(
          `create policy "${table}_select"\\s+on ${table}\\s+for select\\s+using \\(true\\)`,
          "i",
        ),
      );
    }
  });

  // ─── Public INSERT preservation ────────────────────────────────────────

  it("does not drop existing public INSERT policies on contact_submissions and newsletter_subscribers", () => {
    // The original insert_public policies are NOT dropped; only _all_admin is.
    for (const table of PUBLIC_INSERT_TABLES) {
      expect(sql).not.toMatch(
        new RegExp(
          `drop policy if exists "${table}_insert_public" on ${table}`,
          "i",
        ),
      );
    }
  });

  // ─── Admin-only tables have no public (anon) access ────────────────────

  it("removes public access from admin_notifications, webhook_automations, webhook_automation_logs", () => {
    for (const table of ADMIN_ONLY_TABLES) {
      const policiesForTable = extractTablePolicies(sql, table);
      const publicPolicies = policiesForTable.filter(
        (p) => !p.toLowerCase().includes(TO_AUTHENTICATED),
      );
      expect(
        publicPolicies,
        `Table ${table} should have no public (non-authenticated) policies`,
      ).toHaveLength(0);
    }
  });

  // ─── custom_form_submissions specific checks ───────────────────────────

  it("custom_form_submissions does not drop existing select, adds public insert, gates admin write", () => {
    // Original select policy is NOT dropped — verify
    expect(sql).not.toMatch(
      /drop policy if exists "custom_form_submissions_select"/i,
    );

    // Public insert is created by this migration (form submissions)
    expect(sql).toContain("custom_form_submissions_insert");
    expect(sql).toMatch(/on custom_form_submissions for insert\s+with check \(true\)/i);

    // Admin write is gated by permissions
    expect(sql).toContain(
      `on custom_form_submissions for update`,
    );
    expect(sql).toContain(
      `on custom_form_submissions for delete`,
    );
    expect(sql).toContain(
      `on custom_form_submissions for insert\n  ${TO_AUTHENTICATED}`,
    );
  });

  // ─── No remaining anon/unauthenticated write policies on admin tables ──

  it("does not leak write privileges to anon on admin-only tables", () => {
    for (const table of ADMIN_ONLY_TABLES) {
      const policies = extractTablePolicies(sql, table);
      const writePolicies = policies.filter(
        (p) =>
          p.includes("for insert") ||
          p.includes("for update") ||
          p.includes("for delete") ||
          p.includes("for all"),
      );
      for (const pol of writePolicies) {
        expect(pol.toLowerCase()).toContain(TO_AUTHENTICATED);
      }
    }
  });

  // ─── No remaining USAGE (true) WITH CHECK (true) for ALL/FOR ALL ──────

  it("does not introduce new FOR ALL USING (true) WITH CHECK (true) policies", () => {
    const newAllPolicies = [
      ...sql.matchAll(
        /create policy "[^"]+"\s+on \w+\s+for all\s+using \(true\)\s+with check \(true\)/gi,
      ),
    ];
    expect(newAllPolicies).toHaveLength(0);
  });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractTablePolicies(sqlContent: string, table: string): string[] {
  const results: string[] = [];
  const regex = new RegExp(
    `create policy "([^"]+)"\\s+on ${table}`,
    "gi",
  );
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sqlContent)) !== null) {
    // Grab the full policy body up to the next CREATE POLICY or end-of-input
    const bodyStart = regex.lastIndex;
    const nextPolicyIdx = sqlContent.slice(bodyStart).search(
      /\ncreate policy |\ndrop policy /i,
    );
    const body =
      nextPolicyIdx === -1
        ? sqlContent.slice(bodyStart)
        : sqlContent.slice(bodyStart, bodyStart + nextPolicyIdx);
    results.push(`create policy "${match[1]}" on ${table}${body}`);
  }
  return results;
}
