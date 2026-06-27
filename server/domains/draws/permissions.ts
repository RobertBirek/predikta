import type { SupabaseClient } from "@supabase/supabase-js";

import { ApiError } from "../../backups/errors";

type HasPermissionRpcResult = {
  data: boolean | null;
  error: { message: string } | null;
};

type HasPermissionRpcClient = {
  rpc: (
    fn: "has_permission",
    args: {
      _user_id: string;
      _permission: string;
    },
  ) => Promise<HasPermissionRpcResult>;
};

const PERMISSION_MESSAGES: Record<string, string> = {
  "draws.read": "Brak uprawnień do podglądu losowań.",
  "draws.sync": "Brak uprawnień do synchronizacji losowań.",
  "draws.import": "Brak uprawnień do importu losowań.",
  "draws.manage": "Brak uprawnień do zarządzania losowaniami.",
  "draws.settings": "Brak uprawnień do ustawień losowań.",
  "ai.runtime.invoke": "Brak uprawnień do uruchamiania AI dla modułu losowań.",
};

export async function hasDrawsPermission(client: SupabaseClient, userId: string, permission: string): Promise<boolean> {
  const typedClient = client as unknown as HasPermissionRpcClient;
  const { data, error } = await typedClient.rpc("has_permission", {
    _user_id: userId,
    _permission: permission,
  });

  if (error) {
    throw new ApiError(500, "permission_check_failed", error.message);
  }

  return data === true;
}

export async function assertDrawsPermission(client: SupabaseClient, userId: string, permission: string): Promise<void> {
  if (await hasDrawsPermission(client, userId, permission)) {
    return;
  }

  throw new ApiError(403, "forbidden", PERMISSION_MESSAGES[permission] ?? "Brak uprawnień do operacji.");
}
