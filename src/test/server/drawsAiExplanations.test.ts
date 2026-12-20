import type { IncomingMessage, ServerResponse } from "node:http";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { activeDrawsUser } from "../drawsAuthFixture";

const mockReadLimitedJsonBody = vi.fn();
const mockCreateClient = vi.fn();
const fetchMock = vi.fn();
let serviceRpcMock: ReturnType<typeof vi.fn> | null = null;

vi.mock("../../../server/api/body", () => ({
  readLimitedJsonBody: (...args: unknown[]) => mockReadLimitedJsonBody(...args),
}));

vi.mock("../../../server/bootstrap/runtime-config-store", () => ({
  RuntimeConfigStore: class {
    load = vi.fn().mockResolvedValue({
      initialized_at: new Date().toISOString(),
      initialization_mode: "seed_default",
      supabase_url: "https://example.supabase.co",
      anon_key: "anon-key",
      service_role_key: "service-role-key",
      schema_version: "1",
    });
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

import { handleDrawsApiRequest } from "../../../server/domains/draws/router";

function createReq(body: Record<string, unknown>): IncomingMessage {
  return {
    method: "POST",
    url: "/api/draws/ai/explanations",
    headers: {
      authorization: "Bearer user-token",
      origin: "https://example.app",
    },
    socket: { remoteAddress: "127.0.0.1" },
    body,
  } as unknown as IncomingMessage;
}

function createRes() {
  let body = "";
  const res = {
    statusCode: 0,
    setHeader: vi.fn(),
    end: vi.fn((value?: string | Buffer | null) => {
      body = typeof value === "string" ? value : value ? value.toString("utf8") : "";
      return undefined;
    }),
  } as unknown as ServerResponse;

  return { res, getBody: () => body };
}

describe("draws AI explanations route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    mockReadLimitedJsonBody.mockResolvedValue({ kind: "result", source_id: "result-1", consent_given: true });

    const resultQuery = {
      select: vi.fn(() => resultQuery),
      eq: vi.fn(() => resultQuery),
      maybeSingle: vi.fn(async () => ({
        data: {
          id: "result-1",
          game_id: "game-1",
          draw_system_id: 42,
          draw_date: "2026-06-26T00:00:00Z",
          main_numbers: [1, 2, 3, 4, 5, 6],
          special_numbers: [7],
          draw_result_tiers: [
            { tier_code: "prizesValues", prize_amount: 172548.5 },
            { tier_code: "1", prize_amount: 57.5 },
          ],
        },
        error: null,
      })),
    };

    const gameQuery = {
      select: vi.fn(() => gameQuery),
      eq: vi.fn(() => gameQuery),
      maybeSingle: vi.fn(async () => ({
        data: {
          id: "game-1",
          key: "gra-testowa",
          name: "Gra testowa",
          main_numbers_count: 6,
          special_numbers_count: 1,
        },
        error: null,
      })),
    };

    const insertSingle = vi.fn(async () => ({
      data: {
        id: "ai-1",
        user_id: "user-1",
        game_id: "game-1",
        draw_result_id: "result-1",
        generated_set_id: null,
        provider: "provider-1",
        model: "model-1",
        prompt: "prompt",
        explanation: "Wyjaśnienie AI",
        disclaimer_shown: true,
        consent_given: true,
        created_at: "2026-06-26T10:00:00Z",
      },
      error: null,
    }));
    const explanationInsert = {
      insert: vi.fn(() => ({
        select: vi.fn(() => ({
          single: insertSingle,
        })),
      })),
    };

    serviceRpcMock = vi.fn(async (fn: string) => {
      if (fn === "claim_rate_limit") return { data: [{ allowed: true }], error: null };
      if (fn === "has_permission") return { data: true, error: null };
      if (fn === "log_audit_event_as") return { data: null, error: null };
      throw new Error(`Unexpected rpc: ${fn}`);
    });
    const serviceClient = {
      rpc: serviceRpcMock,
      from: vi.fn((table: string) => {
        if (table === "draw_results") return resultQuery;
        if (table === "draw_games") return gameQuery;
        if (table === "draw_ai_explanations") return explanationInsert;
        throw new Error(`Unexpected table: ${table}`);
      }),
    };

    const authClient = activeDrawsUser("user-1");

    mockCreateClient.mockImplementation((url: string, key: string) => {
      if (key === "anon-key") return authClient;
      if (key === "service-role-key") return serviceClient;
      throw new Error(`Unexpected key: ${key}`);
    });

    fetchMock.mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify({
          success: true,
          output: "Wyjaśnienie AI",
          provider_id: "provider-1",
          model_id: "model-1",
          usage: { input_tokens: 10, output_tokens: 20, requests: 1 },
        }),
    });
  });

  it.each([true, false])("strategy report requires one-time consent (%s)", async (consent) => {
    const req = createReq({
      days: 7,
      topic: "comparison",
      consent_given: consent,
      stats: [{ name: "Pro", size: 6, checks: 10, sets: 2, mean: 1.1, baseline: 0.73, peak: 2 }],
    });
    req.url = "/api/draws/ai/strategies";
    mockReadLimitedJsonBody.mockImplementationOnce(async (input) => input.body);
    const { res } = createRes();
    await handleDrawsApiRequest(req, res);
    expect(res.statusCode).toBe(consent ? 200 : 400);
    expect(fetchMock).toHaveBeenCalledTimes(consent ? 1 : 0);
    if (consent) {
      const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(sent.metadata).toEqual({ module: "draws", source_kind: "strategy_report" });
      expect(JSON.stringify(sent)).not.toContain("user-1");
    }
  });

  it.each([
    "Gwarantuję wygraną",
    "Wybierz ten zestaw, zwiększa szanse na wygraną.",
    "Postaw na liczby 3 i 4",
    "Gwa\u200brantujemy wygraną!",
    "Ta metoda daje większą szansę na wygraną.",
    "www.example.com",
    "<a href='test'>link</a>",
    "a".repeat(5001),
  ])("odrzuca niedozwoloną odpowiedź przed zapisem %#", async (output) => {
    fetchMock.mockResolvedValueOnce(Response.json({ success: true, output }));
    const { res, getBody } = createRes();
    await handleDrawsApiRequest(createReq({}), res);
    expect(res.statusCode).toBe(502);
    expect(getBody()).not.toContain(output);
    expect(serviceRpcMock).not.toHaveBeenCalledWith("log_audit_event_as", expect.anything());
  });
  it("przekazuje zgodę i klucz konkretnego żądania, pomija identyfikatory źródła w wiadomościach", async () => {
    const req = createReq({});
    req.headers["idempotency-key"] = "one-request";
    const { res } = createRes();
    await handleDrawsApiRequest(req, res);
    expect(res.statusCode).toBe(201);
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent).toMatchObject({ consent_given: true, idempotency_key: "one-request" });
    expect(JSON.stringify(sent.messages)).not.toMatch(/result-1|game-1/);
  });
  it("nie zwraca surowego błędu bramy AI", async () => {
    fetchMock.mockResolvedValueOnce(new Response("sensitive diagnostics", { status: 502 }));
    const { res, getBody } = createRes();
    await handleDrawsApiRequest(createReq({}), res);
    expect(res.statusCode).toBe(502);
    expect(getBody()).not.toContain("sensitive");
  });
  it("dopuszcza informacyjny opis granic analizy", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        success: true,
        output: "Analiza nie zwiększa szans na wygraną. Każdy zestaw jest równie prawdopodobny.",
      }),
    );
    const { res } = createRes();
    await handleDrawsApiRequest(createReq({}), res);
    expect(res.statusCode).toBe(201);
  });
  it("invokes ai-runtime and stores the explanation", async () => {
    const req = createReq({ kind: "result", source_id: "result-1", consent_given: true });
    const { res, getBody } = createRes();

    const handled = await handleDrawsApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(201);
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent.messages[0].role).toBe("system");
    expect(sent.messages[0].content).toContain(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" }));
    // Każde kolejne płatne wyjaśnienie tego samego wyniku musi mieć oddzielny wpis kosztu.
    expect(sent.idempotency_key).toBeUndefined();
    expect(JSON.stringify(sent.messages)).not.toContain("prizesValues");
    expect(JSON.stringify(sent.messages)).toContain("57.5");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/functions/v1/ai-runtime"),
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer user-token" }),
      }),
    );
    expect(serviceRpcMock).toHaveBeenCalledWith(
      "log_audit_event_as",
      expect.objectContaining({
        _actor_id: "user-1",
        _action: "draws.ai_explanation.created",
        _entity_type: "draw_ai_explanations",
        _entity_id: "ai-1",
      }),
    );
    expect(JSON.parse(getBody())).toMatchObject({
      explanation: {
        id: "ai-1",
        draw_result_id: "result-1",
        consent_given: true,
      },
    });
  });

  it("rejects AI explanation creation without consent", async () => {
    mockReadLimitedJsonBody.mockResolvedValue({ kind: "result", source_id: "result-1", consent_given: false });
    const req = createReq({ kind: "result", source_id: "result-1", consent_given: false });
    const { res, getBody } = createRes();

    const handled = await handleDrawsApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(getBody())).toMatchObject({ code: "validation_error" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects AI explanation creation without permission", async () => {
    const serviceClientRpc = vi.fn(async (fn: string) => {
      if (fn === "has_permission") return { data: false, error: null };
      if (fn === "log_audit_event_as") return { data: null, error: null };
      throw new Error(`Unexpected rpc: ${fn}`);
    });

    mockCreateClient.mockImplementation((url: string, key: string) => {
      if (key === "anon-key") {
        return activeDrawsUser("user-1");
      }
      if (key === "service-role-key") {
        return {
          rpc: serviceClientRpc,
          from: vi.fn(),
        };
      }
      throw new Error(`Unexpected key: ${key}`);
    });

    const req = createReq({ kind: "result", source_id: "result-1", consent_given: true });
    const { res, getBody } = createRes();

    const handled = await handleDrawsApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(403);
    expect(JSON.parse(getBody())).toMatchObject({ code: "forbidden" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(serviceClientRpc).toHaveBeenCalledWith("has_permission", expect.any(Object));
    expect(serviceClientRpc).not.toHaveBeenCalledWith("log_audit_event_as", expect.any(Object));
  });
});
