import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("api keys module contracts", () => {
  it("defines API key storage without plaintext secrets", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260607140000_api_keys_module.sql"),
      "utf8",
    );

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.api_keys");
    expect(sql).toContain("key_hash text NOT NULL UNIQUE");
    expect(sql).toContain("key_prefix text NOT NULL");
    expect(sql).toContain("scopes text[] NOT NULL");
    expect(sql).toContain("ARRAY['read', 'write', 'admin']::text[]");
    expect(sql).not.toContain("key_secret");
    expect(sql).not.toContain("plain");
  });

  it("protects API keys with own-row RLS and admin permissions", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260607140000_api_keys_module.sql"),
      "utf8",
    );

    expect(sql).toContain("ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("owner_user_id = auth.uid()");
    expect(sql).toContain("public.has_permission(auth.uid(), 'api.keys.read')");
    expect(sql).toContain("public.has_permission(auth.uid(), 'api.keys.manage')");
    expect(sql).toContain("'api.keys.read'");
    expect(sql).toContain("'api.keys.manage'");
    expect(sql).toContain("'api_admin'");
  });

  it("routes API key CRUD and verification through backend hashing", () => {
    const router = readFileSync(path.resolve(process.cwd(), "server/api-keys/router.ts"), "utf8");
    const apiRouter = readFileSync(path.resolve(process.cwd(), "server/api/router.ts"), "utf8");

    expect(router).toContain("randomBytes(32)");
    expect(router).toContain("createHash(\"sha256\")");
    expect(router).toContain("/api/api-keys/verify");
    expect(router).toContain("x-admincore-api-key");
    expect(router).toContain("last_used_at");
    expect(apiRouter).toContain("handleApiKeysRequest");
  });
});
