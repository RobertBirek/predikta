import type { IncomingMessage } from "node:http";
import { timingSafeEqual } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { requireSchedulerActor } from "../auth/scheduler";
import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import { SCHEMA_VERSION_SETTING_KEY } from "../bootstrap/constants";
import { serverSupabaseUrl } from "../bootstrap/supabase-url";
import type { BootstrapRuntimeConfig } from "../bootstrap/types";
import { ApiError } from "./errors";
import { parseBearerToken } from "./utils";
import { getAppVersion } from "./version";

type AuthContext = {
  userId: string;
  scheduled?: boolean;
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

export function hasValidRestoreDrillReportToken(providedToken: string | undefined): boolean {
  const expectedToken = process.env.RESTORE_DRILL_REPORT_TOKEN?.trim();
  if (!expectedToken || !providedToken) {
    return false;
  }

  const expected = Buffer.from(expectedToken, "utf8");
  const provided = Buffer.from(providedToken, "utf8");
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

export async function requireRestoreDrillWorkerContext(
  req: IncomingMessage,
): Promise<{ serviceClient: SupabaseClient }> {
  const providedToken =
    typeof req.headers["x-restore-drill-token"] === "string" ? req.headers["x-restore-drill-token"] : undefined;
  if (!hasValidRestoreDrillReportToken(providedToken)) {
    throw new ApiError(401, "unauthorized", "Nieprawidłowy token restore drill.");
  }

  const runtimeConfig = await new RuntimeConfigStore().load();
  if (!runtimeConfig) {
    throw new ApiError(503, "missing_runtime_config", "Brak aktywnej konfiguracji runtime dla managera backupów.");
  }

  return { serviceClient: createServiceClient(runtimeConfig) };
}

export async function requireAdminContext(req: IncomingMessage): Promise<AuthContext> {
  const token = parseBearerToken(req.headers.authorization);
  const scheduled = req.headers.authorization?.startsWith("Worker ");
  if (!token && !scheduled) {
    throw new ApiError(401, "unauthorized", "Brak tokenu autoryzacji.");
  }

  const runtimeConfig = await new RuntimeConfigStore().load();
  if (!runtimeConfig) {
    throw new ApiError(503, "missing_runtime_config", "Brak aktywnej konfiguracji runtime dla managera backupów.");
  }

  if (scheduled) {
    const userId = await requireSchedulerActor(req, runtimeConfig);
    const serviceClient = createServiceClient(runtimeConfig);
    return {
      userId,
      scheduled: true,
      runtimeConfig,
      serviceClient,
      appVersion: getAppVersion(),
      currentSchemaVersion: await getCurrentSchemaVersion(serviceClient),
    };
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
