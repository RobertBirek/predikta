import type { IncomingMessage } from "node:http";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import { SCHEMA_VERSION_SETTING_KEY } from "../bootstrap/constants";
import { serverSupabaseUrl } from "../bootstrap/supabase-url";
import type { BootstrapRuntimeConfig } from "../bootstrap/types";
import { ApiError } from "./errors";
import { parseBearerToken } from "./utils";
import { getAppVersion } from "./version";

type AuthContext = {
  userId: string;
  runtimeConfig: BootstrapRuntimeConfig;
  serviceClient: SupabaseClient;
  appVersion: string;
  currentSchemaVersion: string | null;
};

function createServiceClient(runtimeConfig: BootstrapRuntimeConfig): SupabaseClient {
  return createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.service_role_key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

async function getCurrentSchemaVersion(serviceClient: SupabaseClient): Promise<string | null> {
  const { data, error } = await serviceClient
    .from("app_settings")
    .select("value")
    .eq("key", SCHEMA_VERSION_SETTING_KEY)
    .maybeSingle();

  if (error) {
    return null;
  }

  const value = data?.value;
  if (typeof value === "string") {
    return value;
  }

  if (value && typeof value === "object" && "version" in value) {
    const nested = (value as { version?: unknown }).version;
    if (typeof nested === "string") {
      return nested;
    }
  }

  return null;
}

export function hasSuperAdminRole(roles: string[]): boolean {
  return roles.includes("super_admin");
}

export async function requireAdminContext(req: IncomingMessage): Promise<AuthContext> {
  const token = parseBearerToken(req.headers.authorization);
  if (!token) {
    throw new ApiError(401, "unauthorized", "Brak tokenu autoryzacji.");
  }

  const runtimeConfig = await new RuntimeConfigStore().load();
  if (!runtimeConfig) {
    throw new ApiError(503, "missing_runtime_config", "Brak aktywnej konfiguracji runtime dla managera backupów.");
  }

  const authClient = createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.anon_key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });

  const { data: authData, error: authError } = await authClient.auth.getUser();
  if (authError || !authData.user) {
    throw new ApiError(401, "unauthorized", "Nieprawidłowy token autoryzacji.");
  }

  const serviceClient = createServiceClient(runtimeConfig);

  const { data: rolesData, error: rolesError } = await serviceClient
    .from("user_roles")
    .select("role")
    .eq("user_id", authData.user.id);

  if (rolesError) {
    throw new ApiError(500, "roles_read_failed", `Nie udało się zweryfikować ról użytkownika: ${rolesError.message}`);
  }

  const roles = (rolesData ?? []).map((entry: { role: string }) => entry.role);
  if (!hasSuperAdminRole(roles)) {
    throw new ApiError(403, "forbidden", "Operacja dostępna tylko dla super_admin.");
  }

  const currentSchemaVersion = await getCurrentSchemaVersion(serviceClient);

  return {
    userId: authData.user.id,
    runtimeConfig,
    serviceClient,
    appVersion: getAppVersion(),
    currentSchemaVersion,
  };
}
