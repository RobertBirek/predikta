import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { ApiError } from "../../../server/backups/errors";
import { assertDrawsPermission, hasDrawsPermission } from "../../../server/domains/draws/permissions";

type RpcResponse = { data: boolean | null; error: { message: string } | null };
type DrawsPermissionRpcClient = {
  rpc: (fn: "has_permission", args: { _user_id: string; _permission: string }) => Promise<RpcResponse>;
};

function createClient(response: RpcResponse): DrawsPermissionRpcClient {
  return {
    rpc: vi.fn().mockResolvedValue(response),
  } as unknown as DrawsPermissionRpcClient;
}

describe("draws permissions", () => {
  it("returns true when rpc grants the permission", async () => {
    const client = createClient({ data: true, error: null });

    await expect(hasDrawsPermission(client as unknown as SupabaseClient, "user-1", "draws.sync")).resolves.toBe(true);
    expect(client.rpc).toHaveBeenCalledWith("has_permission", {
      _user_id: "user-1",
      _permission: "draws.sync",
    });
  });

  it("throws 403 when the permission is missing", async () => {
    const client = createClient({ data: false, error: null });
    const promise = assertDrawsPermission(client as unknown as SupabaseClient, "user-1", "draws.import");

    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await expect(promise).rejects.toMatchObject({
      status: 403,
      code: "forbidden",
    });
  });

  it("maps rpc failures to 500", async () => {
    const client = createClient({ data: null, error: { message: "rpc failed" } });

    await expect(
      hasDrawsPermission(client as unknown as SupabaseClient, "user-1", "draws.manage"),
    ).rejects.toMatchObject({
      status: 500,
      code: "permission_check_failed",
    });
  });
});
