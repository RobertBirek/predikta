// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ serve: vi.fn(), rpc: vi.fn(), from: vi.fn(), worker: vi.fn() }));
vi.mock("https://deno.land/std@0.224.0/http/server.ts", () => ({ serve: mocks.serve }));
vi.mock("https://deno.land/x/zod@v3.23.8/mod.ts", () => import("zod/v3"));
vi.mock("../../../supabase/functions/_shared/auth.ts", () => ({
  requireAuthenticatedUser: async () => ({ id: "actor" }),
  AuthError: class extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message);
    }
  },
}));
vi.mock("../../../supabase/functions/_shared/supabaseAdmin.ts", () => ({
  createCallerClient: () => ({ rpc: mocks.worker }),
  createServiceClient: () => mocks,
}));
const runtime = "../../../supabase/functions/ai-providers/index.ts";
await import(runtime);
const handler = mocks.serve.mock.calls[0][0] as (req: Request) => Promise<Response>;
const provider_id = "00000000-0000-4000-8000-000000000075";
const send = (args: object, headers = {}) =>
  handler(
    new Request("https://example.invalid", {
      method: "POST",
      headers: { Authorization: "Bearer test", ...headers },
      body: JSON.stringify({ action: "update_provider", provider_id, ...args }),
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  const query = {
    update: () => query,
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: null, error: { message: "provider read failed" } }),
    upsert: async () => ({ error: null }),
  };
  mocks.from.mockReturnValue(query);
  mocks.rpc.mockImplementation(async (name: string) =>
    name === "has_permission" ? { data: true } : { data: provider_id },
  );
});
it("poświadczenie automatycznego odświeżenia kursów nie upoważnia do zmiany dostawcy", async () => {
  mocks.worker.mockResolvedValue({ data: "actor" });
  const res = await send({ name: "test" }, { "X-Predikta-Worker": "fx" });
  expect(res.status).toBe(403);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("brak potwierdzenia poświadczenia zadania FX blokuje żądanie przed pobraniem kursów", async () => {
  mocks.worker.mockResolvedValue({ error: { code: "42501" } });
  const res = await send({ action: "sync_fx_rates" }, { "X-Predikta-Worker": "fx" });
  expect(res.status).toBe(403);
  expect(mocks.from).not.toHaveBeenCalled();
});
it.each(["ok", "start", "finish"])(
  "harmonogram FX sprawdza uprawnienie, zapis i zakończenie zadania: %s",
  async (failure) => {
    const job = {
      insert: vi.fn(() => job),
      update: vi.fn(() => job),
      eq: () => job,
      select: () => job,
      single: vi
        .fn()
        .mockResolvedValueOnce(failure === "start" ? { error: { message: "private-value" } } : { data: { id: "job" } })
        .mockResolvedValueOnce(failure === "finish" ? { data: null } : { data: { id: "job" } }),
    };
    mocks.worker.mockResolvedValue({ data: "scheduler-actor" });
    const upsert = vi.fn(async () => ({ error: null }));
    mocks.from.mockImplementation((table) => (table === "ai_provider_sync_jobs" ? job : { upsert }));
    const fetchRates = vi.fn(async () =>
      Response.json([{ effectiveDate: "2026-12-18", rates: [{ code: "USD", mid: 4 }] }]),
    );
    vi.stubGlobal("fetch", fetchRates);
    try {
      const res = await send({ action: "sync_fx_rates" }, { "X-Predikta-Worker": "fx" });
      expect(res.status).toBe(failure === "ok" ? 200 : 500);
      expect(await res.text()).not.toContain("private-value");
      expect(mocks.worker).toHaveBeenCalledWith("get_scheduler_actor", { p_scope: "sync_fx_rates" });
      expect(mocks.rpc).toHaveBeenCalledWith("has_permission", {
        _user_id: "scheduler-actor",
        _permission: "ai.providers.sync",
      });
      expect(fetchRates).toHaveBeenCalledTimes(failure === "start" ? 0 : 1);
      expect(upsert).toHaveBeenCalledTimes(failure === "start" ? 0 : 1);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);
it("odrzuca nagłówki przed zapisem i nie zwraca ich treści", async () => {
  const res = await send({ config: { extra_headers: { "X-Custom": "private-value" } } });
  expect(res.status).toBe(400);
  expect(await res.text()).not.toContain("private-value");
  expect(mocks.from).not.toHaveBeenCalled();
});
it("zleca atomowy zapis bez dołączania sekretu do konfiguracji", async () => {
  const res = await send({ api_key: "test-only", config: { budget_monthly_pln: 100 } });
  expect(res.status).toBe(200);
  expect(mocks.rpc).toHaveBeenCalledWith("mutate_ai_provider", {
    p_actor: "actor",
    p_id: provider_id,
    p_action: "update_provider",
    p_values: { config: { budget_monthly_pln: 100 } },
    p_secret: "test-only",
  });
  expect(mocks.from).not.toHaveBeenCalled();
});
it("sygnalizuje awarię zapisu lub audytu bez szczegółów Vault", async () => {
  mocks.rpc.mockImplementation(async (name: string) =>
    name === "has_permission" ? { data: true } : { error: { message: "private-value" } },
  );
  const res = await send({ action: "rotate_secret", api_key: "test-only" });
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain("private-value");
});
it("odmowa modyfikacji budżetu nie ujawnia szczegółów zapisu", async () => {
  mocks.rpc.mockImplementation(async (name: string) =>
    name === "has_permission" ? { data: true } : { error: { code: "42501", message: "private-value" } },
  );
  const res = await send({ config: { budget_monthly_pln: 0 } });
  expect(res.status).toBe(403);
  expect(await res.text()).not.toContain("private-value");
});
it("nie przekazuje błędu bazy w odpowiedzi z listą dostawców", async () => {
  const query = {
    select: () => query,
    range: () => query,
    order: async () => ({ error: { message: "private-value" } }),
  };
  mocks.from.mockReturnValue(query);
  const res = await send({ action: "list_providers" });
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain("private-value");
});
it("błąd odczytu Vault nie oznacza braku klucza dostawcy", async () => {
  const query = {
    select: () => query,
    update: vi.fn(() => query),
    eq: () => query,
    maybeSingle: async () => ({ data: { provider_type: "openai_native" } }),
  };
  mocks.from.mockReturnValue(query);
  mocks.rpc.mockImplementation(async (name: string) =>
    name === "get_ai_provider_api_key_for_runtime" ? { error: { message: "private-value" } } : { data: true },
  );
  const res = await send({ action: "test_connection" });
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain("private-value");
  expect(query.update).not.toHaveBeenCalled();
});
it.each([
  { action: "sync_pricing", failure: "fx_rates" },
  { action: "sync_pricing", failure: "audit" },
  { action: "sync_pricing", failure: "provider" },
  { action: "sync_models", failure: "count" },
  { action: "sync_models", failure: "deactivate" },
  { action: "sync_models", failure: "provider" },
  { action: "sync_models", failure: null },
  { action: "sync_pricing", failure: null },
])("$action potwierdza odczyt i zapis przed zakończeniem zadania (awaria: $failure)", async ({ action, failure }) => {
  const error = { message: "private-value" };
  const statuses: string[] = [];
  const saved: string[] = [];
  if (action === "sync_pricing") {
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name !== "commit_ai_pricing_sync") return { data: true };
      if (failure) return { error };
      return { data: { success: true } };
    });
  }
  mocks.from.mockImplementation((table: string) => {
    let writing = false;
    const query = {
      select: () => query,
      insert: () => query,
      eq: () => query,
      gt: () => query,
      lt: () => query,
      lte: () => query,
      in: () => query,
      order: () => query,
      limit: () => query,
      update: (row: { status: string }) => {
        writing = true;
        if (table === "ai_provider_sync_jobs") statuses.push(row.status);
        return query;
      },
      upsert: async () => {
        saved.push(table);
        return { error: null };
      },
      single: async () =>
        table === "ai_provider_sync_jobs"
          ? { data: { id: "job" } }
          : { data: failure === "provider" ? null : { id: provider_id } },
      maybeSingle: async () =>
        table === "fx_rates"
          ? failure === "fx_rates"
            ? { error }
            : { data: { rate: 4, rate_date: "2026-12-18" } }
          : { data: { provider_type: "openai_native" } },
      then: (resolve: (row: unknown) => void) =>
        resolve(failure === (writing ? "deactivate" : "count") ? { error } : { count: 0 }),
    };
    return query;
  });
  vi.stubGlobal("fetch", async () => Response.json({ data: [{ id: "model" }] }));
  try {
    const res = await send({ action });
    expect(res.status).toBe(failure ? 500 : 200);
    expect(await res.text()).not.toContain("private-value");
    if (action === "sync_pricing") {
      expect(saved).toHaveLength(0);
      if (failure !== "fx_rates")
        expect(mocks.rpc).toHaveBeenCalledWith(
          "commit_ai_pricing_sync",
          expect.objectContaining({
            p_actor: "actor",
            p_provider: provider_id,
            p_job: "job",
            p_prices: expect.any(Array),
          }),
        );
      expect(statuses).toEqual(failure ? ["failed"] : []);
      if (!failure) return;
    } else {
      expect(statuses).toEqual([failure ? "failed" : "success"]);
      expect(saved).toHaveLength(failure === "count" ? 0 : 1);
    }
    expect(mocks.rpc).toHaveBeenCalledWith("log_audit_event_as", expect.objectContaining({ _actor_id: "actor" }));
  } finally {
    vi.unstubAllGlobals();
  }
});
it.each([{ action: "sync_usage" }, { action: "upsert_registered_model", category: "chat", source_model_id: "model" }])(
  "$action odróżnia niedostępność bazy od braku rekordu",
  async (input) => {
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      limit: () => query,
      maybeSingle: async () => ({ error: { message: "private-value" } }),
      insert: vi.fn(() => query),
      single: async () => ({ data: { id: "new" } }),
    };
    mocks.from.mockReturnValue(query);
    const res = await send(input);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("private-value");
    expect(query.insert).not.toHaveBeenCalled();
  },
);
it.each([
  { action: "upsert_model_pricing", model_id: "model", pricing: [{ unit_type: "input_token", price: 2 }] },
  { action: "reorder_registered_models", category: "chat", ordered_ids: [provider_id] },
])("$action potwierdza liczbę zapisów łącznie z audytem i nie zwraca błędów bazy", async (input) => {
  const results = [
    { error: { code: "42501", message: "private-value" } },
    { error: { message: "private-value" } },
    { data: 0 },
    { data: 1 },
  ];
  mocks.rpc.mockImplementation(async (name: string) => (name === "has_permission" ? { data: true } : results.shift()));
  for (const status of [403, 500, 500, 200]) {
    const response = await send(input);
    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain("private-value");
  }
  expect(mocks.from).not.toHaveBeenCalled();
});
it("upsert_model_pricing: brak modelu daje 404, jawne usunięcie cen potwierdza zero stawek", async () => {
  const input = { action: "upsert_model_pricing", model_id: "model", pricing: [] };
  mocks.rpc.mockImplementation(async (name: string) =>
    name === "has_permission" ? { data: true } : { error: { code: "P0002" } },
  );
  expect((await send(input)).status).toBe(404);
  mocks.rpc.mockImplementation(async (name: string) => (name === "has_permission" ? { data: true } : { data: 0 }));
  expect(await (await send(input)).json()).toEqual({ success: true, total: 0 });
});
it("zwraca kontrolowany błąd po odrzuceniu audytu testu połączenia", async () => {
  const query = {
    update: () => query,
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: { provider_type: "openai_native" } }),
    single: async () => ({ data: { id: provider_id } }),
  };
  mocks.from.mockReturnValue(query);
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "has_permission") return { data: true };
    if (name === "get_ai_provider_api_key_for_runtime") return { data: null };
    return { error: { message: "private-value" } };
  });
  const res = await send({ action: "test_connection" });
  expect(mocks.rpc).toHaveBeenCalledWith("log_audit_event_as", expect.objectContaining({ _actor_id: "actor" }));
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain("private-value");
});

it.each([
  { action: "test_connection", hasKey: false },
  { action: "test_connection", hasKey: true },
  { action: "upsert_registered_model", category: "chat", id: provider_id, source_model_id: "test" },
  { action: "delete_registered_model", id: provider_id },
])("$action: audyt dopiero po potwierdzonym zapisie (%j)", async (input) => {
  const query = {
    select: () => query,
    eq: () => query,
    update: () => query,
    delete: () => query,
    maybeSingle: async () => ({ data: { provider_type: "openai_native" } }),
    single: vi
      .fn()
      .mockResolvedValueOnce({ error: { code: "PGRST116", message: "private-value" }, data: null })
      .mockResolvedValueOnce({ data: { id: provider_id }, error: null }),
  };
  mocks.from.mockReturnValue(query);
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "get_ai_provider_api_key_for_runtime")
      return { data: "hasKey" in input && input.hasKey ? "test-key" : null };
    return { data: true };
  });
  vi.stubGlobal("fetch", async () => Response.json({ data: [{ id: "model" }] }));
  try {
    const res = await send(input);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("private-value");
    expect(mocks.rpc.mock.calls.map(([name]) => name)).not.toContain("log_audit_event_as");
    const confirmed = await send(input);
    expect(confirmed.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("log_audit_event_as", expect.objectContaining({ _actor_id: "actor" }));
  } finally {
    vi.unstubAllGlobals();
  }
});

it("get_provider odmawia przed odczytem tabel bez ai.providers.read", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: false });
  expect((await send({ action: "get_provider" })).status).toBe(403);
  expect(mocks.rpc).toHaveBeenCalledWith("has_permission", { _user_id: "actor", _permission: "ai.providers.read" });
  expect(mocks.from).not.toHaveBeenCalled();
});

function catalogPages(models: ReturnType<typeof vi.fn>, prices = vi.fn().mockResolvedValue({ data: [], count: 0 })) {
  const order = vi.fn().mockReturnThis();
  mocks.from.mockImplementation((table: string) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: table === "ai_provider_models" ? order : vi.fn().mockReturnThis(),
    range: table === "ai_provider_models" ? models : prices,
    maybeSingle: async () => ({ data: { id: provider_id } }),
    limit: async () => ({ data: [] }),
    in: async () => ({ data: [] }),
  }));
  return order;
}

const first = { provider_id, id: "1", model_id: "a" };
const last = { provider_id, id: "2", model_id: "b" };
it.each([
  ["błąd REST", { error: { code: "XX000" }, count: 2, data: [last] }],
  ["pusta strona", { data: [], count: 2 }],
  ["zmiana liczby", { data: [last], count: 3 }],
  ["brak liczby", { data: [last], count: null }],
  ["nadmiar", { data: [last, first], count: 2 }],
  ["powtórzony klucz", { data: [{ ...last, id: first.id }], count: 2 }],
  ["powtórzony model", { data: [{ ...last, model_id: first.model_id }], count: 2 }],
  ["obcy dostawca", { data: [{ ...last, provider_id: "other" }], count: 2 }],
])("get_provider odrzuca drugą stronę bez częściowego wyniku (%s)", async (_, page) => {
  const models = vi
    .fn()
    .mockResolvedValueOnce({ data: [first], count: 2 })
    .mockResolvedValueOnce(page);
  catalogPages(models);
  const response = await send({ action: "get_provider" });
  expect(models.mock.calls).toEqual([
    [0, 999],
    [1, 1000],
  ]);
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: expect.any(String) });
});

it.each([0, 999, 1000, 1001, 1002, 2001])("get_provider zwraca %i modeli i 1002 ceny", async (size) => {
  const models = Array.from({ length: size }, (_, i) => ({
    provider_id,
    id: String(i),
    model_id: String(i).padStart(4, "0"),
  }));
  const prices = Array.from({ length: 1002 }, (_, i) => ({
    provider_id,
    model_id: String(Math.floor(i / 3)),
    unit_type: ["cached_input_token", "input_token", "output_token"][i % 3],
    price: i + 1,
    currency: "USD",
  }));
  const pages = (rows: object[]) =>
    vi.fn(async (start: number, end: number) => ({
      data: rows.slice(start, end + 1),
      count: rows.length,
    }));
  const order = catalogPages(pages(models), pages(prices));
  const response = await send({ action: "get_provider" });
  expect(response.status).toBe(200);
  expect(order.mock.calls).toEqual(
    Array(Math.max(1, Math.ceil(size / 1000)))
      .fill([["model_id"], ["id"]])
      .flat(),
  );
  const result = await response.json();
  expect(result.models).toEqual(models);
  expect(result.pricing).toEqual(prices);
  expect(result.pricing_count).toBe(1002);
});
