import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  PROVIDER_TYPES,
  BILLING_MODES,
  MODEL_CATEGORIES,
  createProviderSchema,
  updateProviderSchema,
  upsertRegisteredModelSchema,
  updateProviderModelSchema,
  upsertProviderModelPricingSchema,
  sanitizeAiProviderRow,
  adaptSafeToProvider,
  calculatePricePln,
  type AiProviderSafe,
} from "@/lib/aiProvidersApi";

describe("AI Providers — security and validation", () => {
  it("T-AI-01: createProviderSchema rejects an unknown provider_type", () => {
    const result = createProviderSchema.safeParse({
      name: "Test",
      provider_type: "unknown_provider",
    });
    expect(result.success).toBe(false);
  });

  it("T-AI-02: createProviderSchema accepts all known provider_types", () => {
    for (const type of PROVIDER_TYPES) {
      const result = createProviderSchema.safeParse({ name: "Test", provider_type: type });
      expect(result.success, `Should accept ${type}`).toBe(true);
    }
  });

  it("T-AI-03: AiProviderSafe type does not contain secret_ref", () => {
    // Compile-time check: verify the sanitize function strips secret_ref from a raw row
    const rawRow: Record<string, unknown> = {
      id: "abc",
      name: "OpenAI",
      description: "",
      provider_type: "openai_native",
      base_url: null,
      is_enabled: true,
      status: "connected",
      default_currency: "USD",
      organization_id: null,
      project_id: null,
      workspace_id: null,
      region: null,
      azure_deployment_name: null,
      config: {},
      last_connection_status: null,
      last_connection_checked_at: null,
      last_connection_error: null,
      last_success_at: null,
      last_failure_at: null,
      last_models_sync_at: null,
      last_pricing_sync_at: null,
      created_by: null,
      created_at: "2026-05-19T00:00:00Z",
      updated_at: "2026-05-19T00:00:00Z",
      secret_ref: "ai_provider_abc-123",
      has_secret: true,
    };

    const safe: AiProviderSafe = sanitizeAiProviderRow(rawRow);

    expect("secret_ref" in safe).toBe(false);
    expect(safe.has_secret).toBe(true);
  });

  it("T-AI-04: sanitizeAiProviderRow strips api_key if present in raw row", () => {
    const rawRow: Record<string, unknown> = {
      id: "abc",
      name: "Test",
      description: "",
      provider_type: "openai_native",
      base_url: null,
      is_enabled: false,
      status: "draft",
      default_currency: "USD",
      organization_id: null,
      project_id: null,
      workspace_id: null,
      region: null,
      azure_deployment_name: null,
      config: {},
      last_connection_status: null,
      last_connection_checked_at: null,
      last_connection_error: null,
      last_success_at: null,
      last_failure_at: null,
      last_models_sync_at: null,
      last_pricing_sync_at: null,
      created_by: null,
      created_at: "2026-05-19T00:00:00Z",
      updated_at: "2026-05-19T00:00:00Z",
      api_key: "sk-super-secret-key",
      secret_ref: null,
      has_secret: false,
    };

    const safe = sanitizeAiProviderRow(rawRow);

    expect("api_key" in safe).toBe(false);
    expect("secret_ref" in safe).toBe(false);
  });

  it("T-AI-05: has_permission SQL contract present in permissions migration", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/20260407053342_d116f398-172a-4876-bbf5-24b669c77c19.sql",
    );
    const sql = readFileSync(sqlPath, "utf8");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.has_permission");
    expect(sql).toContain("p.code = _permission");
  });

  it("T-AI-06: vault helpers migration restricts functions to service_role only", () => {
    const sqlPath = path.resolve(process.cwd(), "supabase/migrations/20260519134000_ai_providers_vault_helpers.sql");
    const sql = readFileSync(sqlPath, "utf8");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.upsert_ai_provider_secret");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.upsert_ai_provider_secret");
    expect(sql).toContain("TO service_role");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.get_ai_provider_api_key_for_runtime");
    expect(sql).toContain("SECURITY DEFINER");
  });

  it("T-AI-07: calculatePricePln multiplies price by fx_rate", () => {
    expect(calculatePricePln(0.000002, 4.05)).toBeCloseTo(0.0000081);
    expect(calculatePricePln(1, 4.25)).toBeCloseTo(4.25);
  });

  it("T-AI-08: calculatePricePln returns null when fx_rate is null or zero", () => {
    expect(calculatePricePln(1, null)).toBeNull();
    expect(calculatePricePln(1, 0)).toBeNull();
  });

  it("T-AI-09: safe view migration uses security_invoker and excludes secret_ref", () => {
    const sqlPath = path.resolve(process.cwd(), "supabase/migrations/20260519133000_ai_providers_safe_view.sql");
    const sql = readFileSync(sqlPath, "utf8");
    expect(sql).toContain("security_invoker = on");
    expect(sql).not.toContain("secret_ref,");
    expect(sql).toContain("has_secret");
  });

  it("T-AI-10: AI permissions migration grants to super_admin", () => {
    const sqlPath = path.resolve(process.cwd(), "supabase/migrations/20260519132000_ai_providers_permissions.sql");
    const sql = readFileSync(sqlPath, "utf8");
    expect(sql).toContain("'ai.providers.read'");
    expect(sql).toContain("'ai.providers.manage'");
    expect(sql).toContain("'super_admin'");
  });

  it("T-AI-11: sanitizeAiProviderRow strips nested secrets via deep redaction contract", () => {
    const rawRow: Record<string, unknown> = {
      id: "abc",
      name: "Test",
      description: "",
      provider_type: "openai_native",
      base_url: null,
      is_enabled: true,
      status: "connected",
      default_currency: "USD",
      organization_id: null,
      project_id: null,
      workspace_id: null,
      region: null,
      azure_deployment_name: null,
      config: {
        extra_headers: { Authorization: "Bearer sk-secret" },
        sync_models: true,
        nested: { custom: "sk-secret" },
      },
      last_connection_status: null,
      last_connection_checked_at: null,
      last_connection_error: null,
      last_success_at: null,
      last_failure_at: null,
      last_models_sync_at: null,
      last_pricing_sync_at: null,
      created_by: null,
      created_at: "2026-05-19T00:00:00Z",
      updated_at: "2026-05-19T00:00:00Z",
      secret_ref: "ai_provider_abc",
      has_secret: true,
    };
    const safe = sanitizeAiProviderRow(rawRow);
    expect("secret_ref" in safe).toBe(false);
    expect("api_key" in safe).toBe(false);
    expect(safe.config).toEqual({ sync_models: true });
    expect(JSON.stringify(safe)).not.toContain("sk-secret");
  });

  it("T-AI-12: REDACTED_KEYS set in Edge Function includes authorization", () => {
    // Regression: ensure that when redactSecrets() was updated to be recursive,
    // the Authorization header key was also added to REDACTED_KEYS.
    const efPath = path.resolve(process.cwd(), "supabase/functions/ai-providers/index.ts");
    const src = readFileSync(efPath, "utf8");
    expect(src).toContain('"authorization"');
    // Verify recursive call pattern exists
    expect(src).toContain("redactSecrets(v as Record<string, unknown>)");
  });
});

describe("AI Models — registry, billing and usage", () => {
  it("T-AIM-01: upsertRegisteredModelSchema rejects an unknown category", () => {
    const result = upsertRegisteredModelSchema.safeParse({
      category: "translation",
      provider_id: "00000000-0000-0000-0000-000000000000",
      source_model_id: "gpt-4o",
    });
    expect(result.success).toBe(false);
  });

  it("T-AIM-02: upsertRegisteredModelSchema accepts every known category", () => {
    for (const category of MODEL_CATEGORIES) {
      const result = upsertRegisteredModelSchema.safeParse({
        category,
        provider_id: "11111111-1111-4111-8111-111111111111",
        source_model_id: "model-x",
      });
      expect(result.success, `Should accept ${category}`).toBe(true);
    }
  });

  it("T-AIM-03: createProviderSchema accepts billing_mode and rejects unknown values", () => {
    for (const mode of BILLING_MODES) {
      const ok = createProviderSchema.safeParse({ name: "P", provider_type: "openai_native", billing_mode: mode });
      expect(ok.success, `Should accept ${mode}`).toBe(true);
    }
    const bad = createProviderSchema.safeParse({ name: "P", provider_type: "openai_native", billing_mode: "invoice" });
    expect(bad.success).toBe(false);
  });
  it("odrzuca dodatkowe nagłówki i nie dodaje domyślnych wartości przy częściowej aktualizacji", () => {
    expect(
      createProviderSchema.safeParse({
        name: "P",
        provider_type: "openai_native",
        config: { extra_headers: { X: "private" } },
      }).success,
    ).toBe(false);
    expect(updateProviderSchema.parse({ is_enabled: false })).toEqual({ is_enabled: false });
  });

  it("T-AIM-04: usage RPC migration converts to PLN and grants only to service_role", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260603100200_ai_model_usage.sql"),
      "utf8",
    );
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("cost_pln");
    // PLN base case must short-circuit fx lookup to 1.
    expect(sql).toContain("IF _currency = 'PLN' THEN");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.record_ai_model_usage");
    expect(sql).toContain("TO service_role");
    expect(sql).not.toContain("TO PUBLIC");
  });

  it("T-AIM-05: registry RLS gates reads by permission and writes by service_role", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260603100300_ai_model_registry_rls.sql"),
      "utf8",
    );
    expect(sql).toContain("has_permission(auth.uid(), 'ai.providers.read')");
    expect(sql).toContain("has_permission(auth.uid(), 'ai.usage.read')");
    expect(sql).toContain("FOR ALL TO service_role");
  });

  it("T-AIM-06: new AI permissions are granted to super_admin", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260603100400_ai_models_permissions.sql"),
      "utf8",
    );
    for (const code of ["ai.models.manage", "ai.usage.read", "ai.usage.write"]) {
      expect(sql).toContain(code);
    }
    expect(sql).toContain("SELECT 'super_admin', id FROM public.permissions");
  });

  it("T-AIM-07: runtime permission migration grants invoke access only through permissions", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260605120000_ai_runtime_permission.sql"),
      "utf8",
    );
    expect(sql).toContain("'ai.runtime.invoke'");
    expect(sql).toContain("SELECT 'super_admin', id");
    expect(sql).toContain("ON CONFLICT");
  });

  it("odróżnia brak przeliczenia budżetu od rzeczywistego zera", () => {
    const config = { budget_used: null, budget_used_pln: 4, default_currency: "USD" } as AiProviderSafe;
    expect(adaptSafeToProvider(config).budget_used).toBeNull();
    expect(adaptSafeToProvider({ ...config, budget_used: 0 }).budget_used).toBe(0);
  });

  it("T-AIM-09: AI UI action permissions match backend action permissions", () => {
    const listSrc = readFileSync(
      path.resolve(process.cwd(), "src/pages/admin/settings/ai/AiProvidersListPage.tsx"),
      "utf8",
    );
    const detailSrc = readFileSync(
      path.resolve(process.cwd(), "src/pages/admin/settings/ai/AiProviderDetailsPage.tsx"),
      "utf8",
    );
    for (const src of [listSrc, detailSrc]) {
      expect(src).toContain("useHasPermission('ai.providers.test')");
      expect(src).toContain("useHasPermission('ai.providers.sync')");
      expect(src).toContain("useHasPermission('ai.providers.delete')");
    }
  });

  it("T-AIM-10: provider details removes standalone pricing tab and keeps pricing on models", () => {
    const detailSrc = readFileSync(
      path.resolve(process.cwd(), "src/pages/admin/settings/ai/AiProviderDetailsPage.tsx"),
      "utf8",
    );
    expect(detailSrc).not.toContain('<TabsTrigger value="pricing">Cennik</TabsTrigger>');
    expect(detailSrc).not.toContain('<TabsContent value="pricing">');
    expect(detailSrc).toContain("ProviderModelDetailsDialog");
    expect(detailSrc).toContain("getPrice(pricingByModelId[m.model_id], 'input_token')");
    expect(detailSrc).toContain("getPrice(pricingByModelId[m.model_id], 'output_token')");
    expect(detailSrc).toContain("getPrice(pricingByModelId[m.model_id], 'cached_input_token')");
  });

  it("T-AIM-11: catalog model schemas validate metadata and pricing edits", () => {
    const modelResult = updateProviderModelSchema.safeParse({
      provider_id: "11111111-1111-4111-8111-111111111111",
      model_id: "gpt-4.1",
      display_name: "GPT-4.1",
      input_modalities: ["text", "image"],
      output_modalities: ["text"],
      context_window: 1047576,
      max_output_tokens: 32768,
      knowledge_cutoff: "2024-06-01",
      reasoning_supported: true,
      reasoning_token_support: true,
      cache_supported: true,
    });
    expect(modelResult.success).toBe(true);

    const badPrice = upsertProviderModelPricingSchema.safeParse({
      provider_id: "11111111-1111-4111-8111-111111111111",
      model_id: "gpt-4.1",
      pricing: [{ unit_type: "input_token", price: -1, currency: "USD" }],
    });
    expect(badPrice.success).toBe(false);
    expect(badPrice.error?.issues.map((issue) => issue.path)).toEqual([["pricing", 0, "price"]]);
  });

  it("T-AIM-12: catalog metadata migration and backend actions are permission-gated", () => {
    const migration = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260605133000_ai_model_catalog_metadata.sql"),
      "utf8",
    );
    expect(migration).toContain("input_modalities");
    expect(migration).toContain("output_modalities");
    expect(migration).toContain("knowledge_cutoff");
    expect(migration).toContain("'ai.pricing.manage'");
    expect(migration).toContain("SELECT 'super_admin', id");

    const edgeSrc = readFileSync(path.resolve(process.cwd(), "supabase/functions/ai-providers/index.ts"), "utf8");
    expect(edgeSrc).toContain("update_provider_model");
    expect(edgeSrc).toContain("upsert_model_pricing");
    expect(edgeSrc).toContain('requirePermission(serviceClient, userId, "ai.models.manage")');
    expect(edgeSrc).toContain('requirePermission(serviceClient, userId, "ai.pricing.manage")');
  });
});
