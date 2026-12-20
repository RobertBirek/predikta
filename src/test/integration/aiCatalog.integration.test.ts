// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getServiceClient, isIntegrationAvailable } from "./supabaseFixture";

// Zastępujemy wejście Deno i tożsamość z GoTrue. Edge wykonuje wszystkie
// kontrole uprawnień, zapisy i audyt na jednorazowej bazie przez PostgREST.
const serve = vi.hoisted(() => vi.fn());
vi.mock("https://deno.land/std@0.224.0/http/server.ts", () => ({ serve }));
vi.mock("https://deno.land/x/zod@v3.23.8/mod.ts", () => import("zod/v3"));
vi.mock("../../../supabase/functions/_shared/auth.ts", () => ({
  requireAuthenticatedUser: async () => ({ id: "00000000-0000-4000-8000-000000000101" }),
  AuthError: class extends Error {},
}));
vi.mock("../../../supabase/functions/_shared/supabaseAdmin.ts", () => ({
  createCallerClient: () => ({}),
  createServiceClient: getServiceClient,
}));

describe.skipIf(process.env.PREDIKTA_TEST_DIRECT_REST !== "1" || !isIntegrationAvailable())("katalog AI", () => {
  let handler: (request: Request) => Promise<Response>;
  beforeAll(async () => {
    const entry = "../../../supabase/functions/ai-providers/index.ts";
    await import(entry);
    handler = serve.mock.calls[0][0];
  });
  const send = (body: object) =>
    handler(
      new Request("https://example.invalid", {
        method: "POST",
        headers: { Authorization: "Bearer test" },
        body: JSON.stringify(body),
      }),
    );

  async function catalog() {
    const db = getServiceClient();
    const provider_id = crypto.randomUUID();
    await db
      .from("ai_providers")
      .insert({ id: provider_id, name: "Test", provider_type: "openai_native" })
      .throwOnError();
    await db
      .from("ai_provider_models")
      .insert(["a", "b"].map((model_id) => ({ provider_id, model_id })))
      .throwOnError();
    return { db, provider_id };
  }

  it("odrzucona stawka nie usuwa poprzedniej ceny innej jednostki", async ({ onTestFinished }) => {
    const { db, provider_id } = await catalog();
    onTestFinished(async () => {
      await db.from("ai_providers").delete().eq("id", provider_id).throwOnError();
    });
    const save = (price: number) =>
      send({
        action: "upsert_model_pricing",
        provider_id,
        model_id: "a",
        pricing: [{ unit_type: "input_token", price, currency: "pln" }],
      });
    const read = async () =>
      (
        await db
          .from("ai_model_pricing")
          .select("unit_type,price,currency")
          .eq("provider_id", provider_id)
          .throwOnError()
      ).data;
    await db
      .from("ai_model_pricing")
      .insert({ provider_id, model_id: "a", unit_type: "output_token", price: 4, currency: "USD" })
      .throwOnError();
    expect((await save(10_000_000_000)).ok).toBe(false); // Poza numeric(18,8).
    expect(await read()).toEqual([{ unit_type: "output_token", price: 4, currency: "USD" }]);
    expect(await (await save(3)).json()).toEqual({ success: true, total: 1 });
    expect(await read()).toEqual([{ unit_type: "input_token", price: 3, currency: "PLN" }]);
  });

  it("błędny drugi identyfikator nie zmienia pierwszego priorytetu", async ({ onTestFinished }) => {
    const { db, provider_id } = await catalog();
    onTestFinished(async () => {
      await db.from("ai_providers").delete().eq("id", provider_id).throwOnError();
    });
    const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
    await db
      .from("ai_model_registry")
      .insert([
        { id: a, provider_id, category: "rerank", source_model_id: "a", priority: 10 },
        { id: b, provider_id, category: "rerank", source_model_id: "b", priority: 20 },
      ])
      .throwOnError();
    const save = (ordered_ids: string[]) =>
      send({ action: "reorder_registered_models", category: "rerank", ordered_ids });
    const read = async () =>
      (
        await db
          .from("ai_model_registry")
          .select("id,priority")
          .eq("provider_id", provider_id)
          .order("priority")
          .throwOnError()
      ).data;
    expect((await save([b, crypto.randomUUID()])).ok).toBe(false);
    expect(await read()).toEqual([
      { id: a, priority: 10 },
      { id: b, priority: 20 },
    ]);
    expect((await save([b, b])).ok).toBe(false);
    expect((await save([b, a])).ok).toBe(true);
    expect(await read()).toEqual([
      { id: b, priority: 10 },
      { id: a, priority: 20 },
    ]);
  });
});
