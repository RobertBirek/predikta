/// <reference types="node" />

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Singleton settings seeds", () => {
  it("seeduje domyslny wiersz analytics_settings", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260610150000_landing_extras.sql"),
      "utf8",
    );

    expect(sql).toMatch(/insert into analytics_settings \(id\) values \(true\)\s+on conflict \(id\) do nothing;/i);
  });

  it("seeduje domyslny wiersz cookie_consent_settings", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260610170000_all_remaining_features.sql"),
      "utf8",
    );

    expect(sql).toMatch(/insert into cookie_consent_settings \(id\) values \(true\)\s+on conflict \(id\) do nothing;/i);
  });
});
