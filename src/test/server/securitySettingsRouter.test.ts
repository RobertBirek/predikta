import type { IncomingMessage, ServerResponse } from "node:http";

import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCreateClient = vi.fn();

vi.mock("../../../server/bootstrap/runtime-config-store", () => ({
  RuntimeConfigStore: class {
    load = vi.fn().mockResolvedValue({
      initialized_at: new Date().toISOString(),
      initialization_mode: "attach_existing",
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

import { handleSecuritySettingsApiRequest } from "../../../server/security/router";

function createReq(path: string): IncomingMessage {
  return {
    method: "GET",
    url: path,
    headers: {},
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

describe("handleSecuritySettingsApiRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("udostępnia publiczny odczyt maintenance mode przez backend", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { value: { enabled: true, message: "Przerwa techniczna" } },
      error: null,
    });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));

    mockCreateClient.mockReturnValue({
      from: vi.fn(() => ({ select })),
    });

    const req = createReq("/api/security/maintenance");
    const { res, getBody } = createRes();

    const handled = await handleSecuritySettingsApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(getBody())).toEqual({ enabled: true, message: "Przerwa techniczna" });
  });
});
