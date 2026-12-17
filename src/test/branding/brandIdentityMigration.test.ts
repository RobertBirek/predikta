import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20260913120000_predikta_brand_identity.sql"),
  "utf8",
);

describe("migracja identyfikacji Predikty", () => {
  it("nie daje anon bezpośredniego SELECT do branding_themes", () => {
    expect(migration).not.toMatch(
      /CREATE POLICY "Anyone can read branding themes"\s+ON public\.branding_themes FOR SELECT\s+TO anon, authenticated\s+USING \(true\);/s,
    );
  });

  it("udostępnia anon wyłącznie fontFamily aktywnego motywu przez RPC", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.get_public_branding_theme_typography()");
    expect(migration).toContain("'fontFamily', COALESCE(typography_json->'fontFamily', '{}'::jsonb)");
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.get_public_branding_theme_typography() TO anon, authenticated;",
    );
  });

  it("audytuje każdy rekord faktycznie zmieniony przez seed systemowy", () => {
    expect(migration).toContain("FOR _branding_id IN");
    expect(migration).toContain("RETURNING id");
    expect(migration).toContain("'branding.system_seeded'");
    expect(migration).toContain("'branding_theme.default_set'");
    expect(migration).toContain("'system_actor', 'migration'");
    expect(migration).toContain("'migration_id', '20260913120000_predikta_brand_identity'");
  });

  it("nie nadpisuje seeda po częściowej ręcznej zmianie", () => {
    expect(migration).toContain("AND app_description = 'Platforma startowa dla aplikacji SaaS'");
    expect(migration).toContain("AND primary_color = '#1e293b'");
    expect(migration).toContain("AND default_theme = 'system'");
  });
});
