import type { IncomingMessage, ServerResponse } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleDrawsApiRequest } from "../../../server/domains/draws/router";

vi.mock("../../../server/bootstrap/runtime-config-store", () => ({
  RuntimeConfigStore: class {
    load = async () => ({ supabase_url: "https://example.test", anon_key: "anon", service_role_key: "service" });
  },
}));

afterEach(() => vi.unstubAllGlobals());

async function request(profile: unknown, allowed = true, profileStatus = 200) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (input: string, _init: RequestInit) => {
    const url = new URL(input);
    calls.push(url.pathname);
    if (url.pathname === "/auth/v1/user") return Response.json({ id: "actor" });
    if (url.pathname === "/rest/v1/profiles") {
      return Response.json(profile, { status: profileStatus });
    }
    if (url.pathname === "/rest/v1/rpc/has_permission") return Response.json(allowed);
    if (url.pathname === "/rest/v1/rpc/draw_sync_health")
      return Response.json({ latest_jobs: { results: { status: "failed" } } });
    throw new Error(`Unexpected request: ${url.pathname}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const req = {
    method: "GET",
    url: "/api/draws/sync-health",
    headers: { authorization: "Bearer token" },
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as IncomingMessage;
  const end = vi.fn();
  const res = { setHeader: vi.fn(), end } as unknown as ServerResponse;
  await handleDrawsApiRequest(req, res);
  return { status: res.statusCode, body: JSON.parse(end.mock.calls[0][0]), calls, fetchMock };
}

describe("draws access", () => {
  const active = [{ account_status: "active", deleted_at: null }];

  it.each([
    ["missing", []],
    ["suspended", [{ account_status: "suspended", deleted_at: null }]],
    ["deleted", [{ account_status: "active", deleted_at: "2026-01-01" }]],
    ["incomplete", [{ account_status: "active" }]],
  ])("rejects profile (%s) before privileged operations", async (_, profile) => {
    const response = await request(profile);
    expect(response.status).toBe(403);
    expect(response.calls).toEqual(["/auth/v1/user", "/rest/v1/profiles"]);
  });

  it("fails closed without disclosing profile lookup errors", async () => {
    const response = await request({ message: "private details" }, true, 500);
    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain("private details");
    expect(response.calls).toEqual(["/auth/v1/user", "/rest/v1/profiles"]);
  });

  it("requires draws.sync before reading sync-health", async () => {
    const response = await request(active, false);
    expect(response.status).toBe(403);
    expect(response.calls).not.toContain("/rest/v1/rpc/draw_sync_health");
    expect(JSON.parse(String(response.fetchMock.mock.calls[2][1].body))).toEqual({
      _user_id: "actor",
      _permission: "draws.sync",
    });
  });

  it("checks the token owner's profile with their own credentials and returns permitted jobs", async () => {
    const response = await request(active);
    expect(response.status).toBe(200);
    expect(response.body.latest_jobs.results.status).toBe("failed");
    const [url, init] = response.fetchMock.mock.calls[1];
    expect(new URL(url).searchParams.get("user_id")).toBe("eq.actor");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer token");
    expect(new Headers(init.headers).get("apikey")).toBe("anon");
  });
});
