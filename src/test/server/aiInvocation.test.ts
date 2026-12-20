// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ serve: vi.fn(), rpc: vi.fn(), invoke: vi.fn(), active: true }));
vi.mock("https://deno.land/std@0.224.0/http/server.ts", () => ({ serve: mocks.serve }));
vi.mock("https://deno.land/x/zod@v3.23.8/mod.ts", () => import("zod"));
vi.mock("../../../supabase/functions/_shared/supabaseAdmin.ts", () => ({
  createCallerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "actor" } } }) },
    rpc: async () => ({ data: { enabled: false, required: false, verified: false, age_required: false } }),
  }),
  createServiceClient: () => ({
    rpc: mocks.rpc,
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        update: () => query,
        maybeSingle: async () => ({
          data:
            table === "ai_providers"
              ? { is_enabled: true, provider_type: "openai_native" }
              : table === "profiles"
                ? { account_status: mocks.active ? "active" : "suspended", deleted_at: null }
                : null,
        }),
      };
      return query;
    },
  }),
}));
// Deno's imports are resolved by the mocks above and typechecked separately with deno check.
const runtime = "../../../supabase/functions/ai-runtime/index.ts";
await import(runtime);
const handler = mocks.serve.mock.calls[0][0] as (req: Request) => Promise<Response>;
let claimed = false;
beforeEach(() => {
  vi.clearAllMocks();
  claimed = false;
  mocks.active = true;
  vi.stubGlobal("Deno", { env: { get: () => undefined } });
  vi.stubGlobal("fetch", mocks.invoke);
  mocks.invoke.mockImplementation(async () =>
    Response.json({
      usage: { prompt_tokens: 2, completion_tokens: 2 },
      choices: [{ message: { content: "Historia" } }],
    }),
  );
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "has_permission") return { data: true };
    if (name === "claim_rate_limit") return { data: [{ allowed: true }] };
    if (name === "claim_ai_request") {
      const data = !claimed;
      claimed = true;
      return { data };
    }
    if (name === "get_active_models")
      return {
        data: [
          { model_id: "x", provider_id: "p", params: { max_tokens: 200 } },
          { model_id: "y", provider_id: "p" },
        ],
      };
    if (name === "get_ai_provider_api_key_for_runtime") return { data: "synthetic" };
    if (name === "reserve_ai_attempt") return { data: { id: "hold" } };
    if (name === "finish_ai_attempt") return { data: "usage" };
    throw Error("Unexpected RPC: " + name);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});
function ask(input: Record<string, unknown> = {}) {
  return handler(
    new Request("https://example.invalid", {
      method: "POST",
      headers: { authorization: "Bearer test" },
      body: JSON.stringify({
        action: "invoke",
        category: "chat",
        input: "opis",
        metadata: { module: "draws", source_kind: "result" },
        consent_given: true,
        ...input,
      }),
    }),
  );
}
it("T-AIM-08: brak ai.runtime.invoke zatrzymuje wywołanie przed rezerwacją", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: false });
  expect((await ask()).status).toBe(403);
  expect(mocks.rpc).toHaveBeenCalledWith("has_permission", { _user_id: "actor", _permission: "ai.runtime.invoke" });
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.invoke).not.toHaveBeenCalled();
});
it("T-AIM-08: jedna zgoda obejmuje jedno wysłanie także przy odmowie HTTP 429", async () => {
  mocks.invoke.mockImplementation(async () => Response.json({}, { status: 429 }));
  const response = await ask();
  expect(response.status).toBe(502);
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
  expect((await response.json()).error_code).toBe("provider_rejected");
});
it("blokuje ponowienie przed połączeniem z płatnym modelem", async () => {
  const [a, b] = await Promise.all([ask({ idempotency_key: "one" }), ask({ idempotency_key: "one" })]);
  expect([a.status, b.status].sort()).toEqual([200, 409]);
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "finish_ai_attempt")).toHaveLength(1);
});
it("wymaga zgody dla danych losowań w runtime", async () => {
  expect((await ask({ consent_given: false })).status).toBe(400);
  expect(mocks.invoke).not.toHaveBeenCalled();
});
it("nie wysyła żądania z nieaktywnego profilu", async () => {
  mocks.active = false;
  expect((await ask()).status).toBe(403);
  expect(mocks.invoke).not.toHaveBeenCalled();
});
it("wymaga zgody także po pominięciu metadanych i dla treści administratora", async () => {
  for (const metadata of [{}, { source: "seo" }]) {
    expect((await ask({ metadata, consent_given: undefined })).status).toBe(400);
  }
  expect(mocks.invoke).not.toHaveBeenCalled();
});
it("po niepewnym koszcie zapytania nie wysyła danych do innego modelu", async () => {
  mocks.invoke.mockRejectedValueOnce(new Error("timeout"));
  const response = await ask();
  expect(response.status).toBe(502);
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).toHaveBeenCalledWith("finish_ai_attempt", expect.objectContaining({ p_outcome: "usage_unknown" }));
});
it("wybiera kolejny model przed wysłaniem, gdy pierwszy nie ma środków", async () => {
  const normal = mocks.rpc.getMockImplementation()!;
  let first = true;
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "reserve_ai_attempt" && first) {
      first = false;
      return { data: { error: "quota_exceeded" } };
    }
    return normal(name);
  });
  const response = await ask();
  expect(response.status).toBe(200);
  expect((await response.json()).model_id).toBe("y");
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "finish_ai_attempt")).toHaveLength(1);
});
it.each([
  [100, 0],
  [0, 100],
])("utrzymuje rezerwację po niepełnym rozliczeniu %i/%i", async (input, output) => {
  mocks.invoke.mockResolvedValueOnce(
    Response.json({
      usage: { prompt_tokens: input, completion_tokens: output },
      choices: [{ message: { content: "Opis statystyk." } }],
    }),
  );
  const response = await ask();
  expect((await response.json()).error_code).toBe("usage_unknown");
  expect(mocks.rpc).toHaveBeenCalledWith(
    "finish_ai_attempt",
    expect.objectContaining({
      p_outcome: "usage_unknown",
      p_input: 0,
      p_output: 0,
    }),
  );
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
});
it.each([502, 504])("nie ponawia po niejednoznacznym HTTP %i", async (status) => {
  mocks.invoke.mockResolvedValueOnce(Response.json({ error: "unavailable" }, { status }));
  expect((await ask()).status).toBe(502);
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).toHaveBeenCalledWith("finish_ai_attempt", expect.objectContaining({ p_outcome: "usage_unknown" }));
});
it("nie uruchamia kolejnego modelu po błędzie dostawcy z rozliczonym użyciem", async () => {
  mocks.invoke.mockResolvedValueOnce(
    Response.json({ usage: { prompt_tokens: 2, completion_tokens: 10 } }, { status: 503 }),
  );
  expect((await ask()).status).toBe(502);
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).toHaveBeenCalledWith("finish_ai_attempt", expect.objectContaining({ p_input: 2, p_output: 10 }));
});
it("nie pozwala przekroczyć limitu modelu parametrem klienta", async () => {
  expect((await ask({ params: { max_tokens: 8000 } })).status).toBe(200);
  expect(mocks.rpc).toHaveBeenCalledWith("reserve_ai_attempt", expect.objectContaining({ p_max: 200 }));
  expect(JSON.parse(mocks.invoke.mock.calls[0][1].body).max_completion_tokens).toBe(200);
});
it("rozlicza odmowę raz, bez kolejnego modelu", async () => {
  mocks.invoke.mockImplementation(async () =>
    Response.json({
      usage: { prompt_tokens: 2, completion_tokens: 2 },
      choices: [{ message: { content: "Gwarantujemy wygraną!" } }],
    }),
  );
  expect((await ask()).status).toBe(422);
  expect(mocks.rpc).toHaveBeenCalledWith(
    "finish_ai_attempt",
    expect.objectContaining({ p_outcome: "blocked", p_input: 2, p_output: 2 }),
  );
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
});
it("wstrzymuje ponowienia przy braku liczników", async () => {
  mocks.invoke.mockImplementation(async () => Response.json({ choices: [{ message: { content: "opis" } }] }));
  expect((await ask()).status).toBe(502);
  expect(mocks.rpc).toHaveBeenCalledWith("finish_ai_attempt", expect.objectContaining({ p_outcome: "usage_unknown" }));
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
});
it("nie wydaje wyniku bez potwierdzenia zapisu kosztu", async () => {
  const normal = mocks.rpc.getMockImplementation()!;
  mocks.rpc.mockImplementation(async (name: string) => (name === "finish_ai_attempt" ? { data: null } : normal(name)));
  const response = await ask();
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("Historia");
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
});
it("brak budżetu przy rezerwacji zatrzymuje wszystkie płatne wywołania", async () => {
  const normal = mocks.rpc.getMockImplementation()!;
  mocks.rpc.mockImplementation(async (name: string) =>
    name === "reserve_ai_attempt" ? { data: { error: "quota_exceeded" } } : normal(name),
  );
  const response = await ask();
  expect(response.status).toBe(429);
  expect((await response.json()).error_code).toBe("quota_exceeded");
  expect(mocks.invoke).not.toHaveBeenCalled();
});
