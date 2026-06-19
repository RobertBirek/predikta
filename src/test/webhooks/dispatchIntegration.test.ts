import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  dispatchToWebhook,
  parseRetryCount,
  parseTimeoutSeconds,
  type DispatchAdminClient,
  type WebhookRow,
} from "../../../supabase/functions/_shared/dispatchWebhook";
import { computeWebhookHmac } from "../../../supabase/functions/_shared/webhookHmac";

type CapturedRequest = { url: string; init: RequestInit };
type LogRow = Record<string, unknown>;

function createMockAdminClient(opts: {
  vaultSecret?: string | null;
  vaultError?: string | null;
} = {}): { client: DispatchAdminClient; logs: LogRow[]; rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> } {
  const logs: LogRow[] = [];
  const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];

  const client: DispatchAdminClient = {
    rpc: async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (opts.vaultError) {
        return { data: null, error: { message: opts.vaultError } };
      }
      return { data: opts.vaultSecret ?? null, error: null };
    },
    from: (_table: string) => ({
      insert: async (row) => {
        logs.push(row);
        return { error: null };
      },
    }),
  };

  return { client, logs, rpcCalls };
}

function makeWebhook(overrides: Partial<WebhookRow> = {}): WebhookRow {
  return {
    id: "wh-1",
    name: "Test Webhook",
    url: "https://example.test/hook",
    events: ["user.created"],
    is_active: true,
    secret_ref: null,
    retry_count: 0,
    timeout_seconds: 5,
    secret: null,
    ...overrides,
  };
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("dispatch-webhook integration (T-20)", () => {
  it("wysyla POST z X-Webhook-Signature gdy webhook ma secret w vault", async () => {
    const secret = "super-tajny-vault-secret";
    const { client, logs, rpcCalls } = createMockAdminClient({ vaultSecret: secret });
    const captured: CapturedRequest[] = [];

    fetchMock.mockImplementation(async (url, init) => {
      captured.push({ url: String(url), init: init as RequestInit });
      return new Response("ok", { status: 200 });
    });

    const result = await dispatchToWebhook({
      supabaseAdmin: client,
      webhook: makeWebhook({ secret_ref: "550e8400-e29b-41d4-a716-446655440000" }),
      event: "user.created",
      payload: { user_id: "u-1", email: "test@example.com" },
      functionStartedAt: Date.now(),
    });

    expect(result.success).toBe(true);
    expect(result.attempts).toBe(1);
    expect(result.status).toBe(200);

    expect(captured).toHaveLength(1);
    const [req] = captured;
    expect(req.url).toBe("https://example.test/hook");
    expect(req.init.method).toBe("POST");

    const headers = req.init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["X-Webhook-Signature"]).toMatch(/^sha256=[a-f0-9]{64}$/);

    // Parytet HMAC: nagłówek musi odpowiadać HMAC-SHA256(secret, body)
    const sentBody = req.init.body as string;
    const expectedSig = await computeWebhookHmac(secret, sentBody);
    expect(headers["X-Webhook-Signature"]).toBe(expectedSig);

    // Body zawiera event + payload + timestamp
    const parsed = JSON.parse(sentBody) as {
      event: string;
      payload: Record<string, unknown>;
      timestamp: string;
    };
    expect(parsed.event).toBe("user.created");
    expect(parsed.payload).toEqual({ user_id: "u-1", email: "test@example.com" });
    expect(parsed.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // Audit: jeden wpis logu attemptu, sukces
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      webhook_id: "wh-1",
      event: "user.created",
      response_status: 200,
      success: true,
      is_success: true,
      attempt_number: 1,
    });

    // RPC: pobranie sekretu z vault
    expect(rpcCalls).toEqual([
      { fn: "get_webhook_secret", params: { _secret_ref: "550e8400-e29b-41d4-a716-446655440000" } },
    ]);
  });

  it("nie wysyla naglowka X-Webhook-Signature gdy webhook nie ma secretu", async () => {
    const { client } = createMockAdminClient({ vaultSecret: null });
    const captured: CapturedRequest[] = [];

    fetchMock.mockImplementation(async (url, init) => {
      captured.push({ url: String(url), init: init as RequestInit });
      return new Response("ok", { status: 200 });
    });

    const result = await dispatchToWebhook({
      supabaseAdmin: client,
      webhook: makeWebhook({ secret_ref: null, secret: null }),
      event: "user.created",
      payload: {},
      functionStartedAt: Date.now(),
    });

    expect(result.success).toBe(true);
    const headers = captured[0].init.headers as Record<string, string>;
    expect(headers["X-Webhook-Signature"]).toBeUndefined();
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("uzywa legacy `secret` gdy vault nie zwraca wartosci", async () => {
    const legacy = "legacy-plain-secret";
    const { client } = createMockAdminClient({ vaultSecret: null });
    const captured: CapturedRequest[] = [];

    fetchMock.mockImplementation(async (url, init) => {
      captured.push({ url: String(url), init: init as RequestInit });
      return new Response("ok", { status: 200 });
    });

    await dispatchToWebhook({
      supabaseAdmin: client,
      webhook: makeWebhook({ secret_ref: null, secret: legacy }),
      event: "user.created",
      payload: { x: 1 },
      functionStartedAt: Date.now(),
    });

    const headers = captured[0].init.headers as Record<string, string>;
    const sentBody = captured[0].init.body as string;
    const expectedSig = await computeWebhookHmac(legacy, sentBody);
    expect(headers["X-Webhook-Signature"]).toBe(expectedSig);
  });

  it("nie ponawia gdy odbiorca odpowiada 2xx (jedna proba)", async () => {
    const { client, logs } = createMockAdminClient({ vaultSecret: "s" });
    fetchMock.mockResolvedValue(new Response("done", { status: 200 }));

    const result = await dispatchToWebhook({
      supabaseAdmin: client,
      webhook: makeWebhook({
        secret_ref: "550e8400-e29b-41d4-a716-446655440000",
        retry_count: 3,
      }),
      event: "user.created",
      payload: {},
      functionStartedAt: Date.now(),
    });

    expect(result.success).toBe(true);
    expect(result.attempts).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logs).toHaveLength(1);
  });

  it("kolejkuje retry gdy budzet czasu jest wyczerpany", async () => {
    const { client, logs } = createMockAdminClient();
    fetchMock.mockResolvedValue(new Response("server error", { status: 500 }));

    // Symulujemy ze juz 27.9s minelo z budzetu 28s — kolejny retry sie nie zmiesci.
    const fakeStart = 0;
    const fakeNow = () => 27_900;

    const result = await dispatchToWebhook({
      supabaseAdmin: client,
      webhook: makeWebhook({ retry_count: 3 }),
      event: "user.created",
      payload: {},
      functionStartedAt: fakeStart,
      now: fakeNow,
    });

    expect(result.success).toBe(false);
    expect(result.response_body).toBe("queued_for_retry");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // 1 attempt log + 1 queued_for_retry log
    expect(logs).toHaveLength(2);
    expect(logs[1]).toMatchObject({
      response_body: "queued_for_retry",
      attempt_number: 2,
      success: false,
    });
  });

  it("propaguje blad z RPC vault jako wyjatek (nie cichuje)", async () => {
    const { client } = createMockAdminClient({ vaultError: "permission denied" });
    fetchMock.mockResolvedValue(new Response("ok", { status: 200 }));

    await expect(
      dispatchToWebhook({
        supabaseAdmin: client,
        webhook: makeWebhook({ secret_ref: "550e8400-e29b-41d4-a716-446655440000" }),
        event: "user.created",
        payload: {},
        functionStartedAt: Date.now(),
      }),
    ).rejects.toThrow(/vault_read_failed/);
  });

  it("passes redirect: 'error' to fetch to block SSRF via redirects", async () => {
    const { client } = createMockAdminClient();
    fetchMock.mockResolvedValue(new Response("ok", { status: 200 }));

    await dispatchToWebhook({
      supabaseAdmin: client,
      webhook: makeWebhook(),
      event: "user.created",
      payload: {},
      functionStartedAt: Date.now(),
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(init?.redirect).toBe("error");
  });
});

describe("dispatch-webhook helpers (T-20)", () => {
  it("parseRetryCount klamruje wartosci do <0, 10>", () => {
    expect(parseRetryCount(undefined)).toBe(3);
    expect(parseRetryCount(NaN)).toBe(3);
    expect(parseRetryCount(-5)).toBe(0);
    expect(parseRetryCount(99)).toBe(10);
    expect(parseRetryCount(2.7)).toBe(2);
  });

  it("parseTimeoutSeconds klamruje wartosci do <1, 30>", () => {
    expect(parseTimeoutSeconds(undefined)).toBe(10);
    expect(parseTimeoutSeconds(0)).toBe(1);
    expect(parseTimeoutSeconds(60)).toBe(30);
    expect(parseTimeoutSeconds(15)).toBe(15);
  });
});
