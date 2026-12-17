import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { handleDrawsApiRequest } from "../../../server/domains/draws/router";
import { activeDrawsUser } from "../drawsAuthFixture";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("../../../server/bootstrap/runtime-config-store", () => ({
  RuntimeConfigStore: class {
    load = async () => ({ supabase_url: "https://example.test", anon_key: "anon", service_role_key: "service" });
  },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, key: string) => (key === "service" ? { rpc } : activeDrawsUser("admin")),
}));

async function request(allowed: boolean, result?: unknown) {
  rpc.mockReset().mockResolvedValueOnce({ data: allowed }).mockResolvedValue(result);
  const req = {
    method: "GET",
    url: "/api/draws/check-gaps",
    headers: { authorization: "Bearer token" },
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as IncomingMessage;
  const end = vi.fn();
  const res = { setHeader: vi.fn(), end } as unknown as ServerResponse;
  await handleDrawsApiRequest(req, res);
  return { status: res.statusCode, body: JSON.parse(end.mock.calls[0][0]) };
}

describe("GET /api/draws/check-gaps", () => {
  it("returns server aggregates, not a REST page of draws", async () => {
    const games = [{ game_id: "one", total_draws: 1201, missing_draws: 2, last_missing: "2026-03-29 22:00" }];
    expect(await request(true, { data: games })).toEqual({ status: 200, body: { games } });
    expect(rpc).toHaveBeenLastCalledWith("check_draw_schedule_gaps", undefined);
  });
  it("requires draws.manage before querying history", async () => {
    expect((await request(false)).status).toBe(403);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("has_permission", { _user_id: "admin", _permission: "draws.manage" });
  });
  it("does not turn a failed aggregate into a clean report", async () => {
    const response = await request(true, { data: null, error: { message: "private details" } });
    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain("private details");
  });
});
