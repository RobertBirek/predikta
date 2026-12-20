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

  for (const size of [999, 1000, 1001, 1002, 2001]) {
    it(`zwraca w kolejności wszystkie modele jednego dostawcy (${size})`, async ({ onTestFinished }) => {
      const db = getServiceClient();
      const provider_id = crypto.randomUUID();
      const other = crypto.randomUUID();
      onTestFinished(async () => {
        await db.from("ai_providers").delete().in("id", [provider_id, other]).throwOnError();
      });
      await db
        .from("ai_providers")
        .insert([provider_id, other].map((id) => ({ id, name: id, provider_type: "openai_native" })))
        .throwOnError();
      const expected = Array.from({ length: size }, (_, i) => ({
        provider_id,
        id: crypto.randomUUID(),
        model_id: "m" + String(i).padStart(4, "0"),
      }));
      await db
        .from("ai_provider_models")
        .insert([...expected].reverse().concat({ ...expected[0], id: crypto.randomUUID(), provider_id: other }))
        .throwOnError();
      const page = await db.from("ai_provider_models").select("id").eq("provider_id", provider_id).throwOnError();
      expect(page.data).toHaveLength(Math.min(size, 1000));
      const response = await send({ action: "get_provider", provider_id });
      expect(response.status).toBe(200);
      const { models } = await response.json();
      expect(models).toMatchObject(expected);
    });
  }

  it("odczytuje wszystkie 1002 ceny i zachowuje je przy zmianie nazwy", async ({ onTestFinished }) => {
    const { db, provider_id } = await catalog();
    onTestFinished(async () => {
      await db.from("ai_providers").delete().eq("id", provider_id).throwOnError();
    });
    const extra = Array.from({ length: 332 }, (_, i) => ({ provider_id, model_id: "x" + String(i).padStart(3, "0") }));
    await db.from("ai_provider_models").insert(extra).throwOnError();
    const expected = ["a", "b", ...extra.map((m) => m.model_id)].flatMap((model_id, i) =>
      ["cached_input_token", "input_token", "output_token"].map((unit_type, j) => ({
        model_id,
        unit_type,
        price: i * 3 + j + 1,
        currency: "USD",
      })),
    );
    await db
      .from("ai_model_pricing")
      .insert(expected.map((row) => ({ ...row, provider_id })))
      .throwOnError();
    const first = await db.from("ai_model_pricing").select("id").eq("provider_id", provider_id).throwOnError();
    expect(first.data).toHaveLength(1000);
    const read = async () => {
      const result = await (await send({ action: "get_provider", provider_id })).json();
      expect(result.pricing).toHaveLength(1002);
      expect(result.pricing_count).toBe(1002);
      expect(result.pricing.filter((row: { model_id: string }) => row.model_id === "x331")).toHaveLength(3);
      expect(result.pricing).toMatchObject(expected);
      return result.models;
    };
    await read();
    expect(
      (await send({ action: "update_provider_model", provider_id, model_id: "x331", display_name: "Nowa" })).ok,
    ).toBe(true);
    expect(await read()).toContainEqual(expect.objectContaining({ model_id: "x331", display_name: "Nowa" }));
  });

  it("publikuje automatyczny katalog z jednym sukcesem i audytem", async ({ onTestFinished }) => {
    const { db, provider_id } = await catalog();
    onTestFinished(async () => {
      await db.from("ai_providers").delete().eq("id", provider_id).throwOnError();
    });
    const result = await (await send({ action: "sync_pricing", provider_id })).json();
    expect(result.success).toBe(true);
    expect(result.total).toBeGreaterThan(0);
    expect(result.pricing_added).toBe(result.total);
    const jobs = await db.from("ai_provider_sync_jobs").select("status").eq("provider_id", provider_id).throwOnError();
    expect(jobs.data).toEqual([{ status: "success" }]);
    const audit = await db
      .from("audit_logs")
      .select("action")
      .eq("entity_id", provider_id)
      .eq("action", "ai_provider.pricing_synced")
      .throwOnError();
    expect(audit.data).toHaveLength(1);
  });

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
