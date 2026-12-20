import { expect, it } from "vitest";
import { getServiceClient, isIntegrationAvailable } from "./supabaseFixture";

it.skipIf(process.env.PREDIKTA_TEST_DIRECT_REST !== "1" || !isIntegrationAvailable())(
  "dwa połączenia konkurują o wspólny budżet AI i rozliczają jedną próbę",
  async () => {
    const client = getServiceClient();
    const id = crypto.randomUUID();
    const claim = () => client.rpc("claim_ai_request", { p_user: id, p_key: "once" }).throwOnError();
    expect((await Promise.all([claim(), claim()])).map((r) => r.data).sort()).toEqual([false, true]);
    await client
      .from("ai_providers")
      .insert({ id, name: "Dostawca testowy", provider_type: "openai_compatible", default_currency: "PLN" })
      .throwOnError();
    try {
      await client
        .from("ai_provider_budgets")
        .insert({ provider_id: id, period: "monthly", budget_amount_pln: 1, hard_limit_enabled: true, currency: "PLN" })
        .throwOnError();
      await client
        .from("ai_model_pricing")
        .insert(
          ["input_token", "output_token"].map((unit_type) => ({
            provider_id: id,
            model_id: "x",
            unit_type,
            price: 200,
            currency: "PLN",
          })),
        )
        .throwOnError();
      const reserve = () =>
        client
          .rpc("reserve_ai_attempt", {
            p_provider: id,
            p_model: "x",
            p_feature: "result",
            p_reason: null,
            p_bytes: 2000,
            p_max: 2000,
          })
          .throwOnError();
      const attempts = (await Promise.all([reserve(), reserve()])).map((r) => r.data);
      expect(attempts.filter((a) => a.error === "quota_exceeded")).toHaveLength(1);
      const attempt = attempts.find((a) => a.id);
      expect(attempt).toBeTruthy();
      const finish = () =>
        client
          .rpc("finish_ai_attempt", {
            p_id: attempt.id,
            p_category: "chat",
            p_outcome: "ok",
            p_input: 1000,
            p_cached: 0,
            p_output: 500,
          })
          .throwOnError();
      const [a, b] = await Promise.all([finish(), finish()]);
      expect(a.data).toBeTruthy();
      expect(a.data).toBe(b.data);
      const usage = await client.from("ai_model_usage").select("id,cost_pln").eq("provider_id", id).throwOnError();
      expect(usage.data).toEqual([{ id: a.data, cost_pln: 0.3 }]);
    } finally {
      await client.from("ai_providers").delete().eq("id", id).throwOnError();
    }
  },
);
