import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

describe("registration age attestation migration", () => {
  it("chroni atestacje RLS i nie daje rolom klienckim bezpośredniego zapisu", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260914120000_registration_age_attestations.sql"),
      "utf8",
    );

    expect(sql).toMatch(/create table if not exists public\.registration_age_attestations/i);
    expect(sql).toMatch(/user_id uuid not null references auth\.users\(id\) on delete cascade/i);
    expect(sql).toMatch(/attested_at timestamptz not null default now\(\)/i);
    expect(sql).toMatch(/attested_ip inet/i);
    expect(sql).toMatch(/alter table public\.registration_age_attestations enable row level security/i);
    expect(sql).not.toMatch(
      /registration_age_attestations[\s\S]*for\s+(insert|update|delete)\s+to\s+(anon|authenticated)/i,
    );
  });
});
