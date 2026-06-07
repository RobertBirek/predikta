import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Public analytics config contract", () => {
  it("udostępnia publiczne RPC bez otwierania app_settings dla anon", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260607120000_public_analytics_config.sql"),
      "utf8",
    );

    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.get_public_analytics_config()");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("RETURNS TABLE");
    expect(sql).toContain("enabled boolean");
    expect(sql).toContain("gtm_container_id text");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.get_public_analytics_config() TO anon, authenticated;");
    expect(sql).not.toContain("GRANT SELECT ON public.app_settings TO anon");
  });
});
