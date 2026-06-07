import type { IncomingMessage } from "node:http";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import { SCHEMA_VERSION_SETTING_KEY } from "../bootstrap/constants";
import { serverSupabaseUrl } from "../bootstrap/supabase-url";
import type { BootstrapRuntimeConfig } from "../bootstrap/types";
import { ApiError } from "../backups/errors";
import { parseBearerToken } from "../backups/utils";
import { getAppVersion } from "../backups/version";

type MigrationAuthContext = {
  userId: string;
  profileId: string;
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

function extractSchemaVersion(value: unknown): string | null {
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

async function getCurrentSchemaVersion(serviceClient: SupabaseClient): Promise<string | null> {
  const { data, error } = await serviceClient
    .from("app_settings")
    .select("value")
    .eq("key", SCHEMA_VERSION_SETTING_KEY)
    .maybeSingle();

  if (error) {
    return null;
  }

  return extractSchemaVersion(data?.value ?? null);
}

export async function requireSuperAdminContext(req: IncomingMessage): Promise<MigrationAuthContext> {
  const token = parseBearerToken(req.headers.authorization);
  if (!token) {
    throw new ApiError(401, "unauthorized", "Brak tokenu autoryzacji.");
  }

  const runtimeConfig = await new RuntimeConfigStore().load();
  if (!runtimeConfig) {
    throw new ApiError(503, "missing_runtime_config", "Brak aktywnej konfiguracji runtime.");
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
    throw new ApiError(401, "unauthorized", "Nieprawidlowy token autoryzacji.");
  }

  const serviceClient = createServiceClient(runtimeConfig);

  const { data: roleRows, error: roleError } = await serviceClient
    .from("user_roles")
    .select("role")
    .eq("user_id", authData.user.id);

  if (roleError) {
    throw new ApiError(500, "roles_read_failed", `Nie udalo sie odczytac rol: ${roleError.message}`);
  }

  const roles = (roleRows ?? []).map((row: { role: string }) => row.role);
  if (!roles.includes("super_admin")) {
    throw new ApiError(403, "forbidden", "Operacja dostepna tylko dla super_admin.");
  }

  const { data: profileRow, error: profileError } = await serviceClient
    .from("profiles")
    .select("id")
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (profileError) {
    throw new ApiError(500, "profile_read_failed", `Nie udalo sie odczytac profilu: ${profileError.message}`);
  }

  if (!profileRow?.id) {
    throw new ApiError(409, "profile_not_found", "Brak profilu dla zalogowanego super_admin.");
  }

  const currentSchemaVersion = await getCurrentSchemaVersion(serviceClient);

  return {
    userId: authData.user.id,
    profileId: String(profileRow.id),
    runtimeConfig,
    serviceClient,
    appVersion: getAppVersion(),
    currentSchemaVersion,
  };
}
