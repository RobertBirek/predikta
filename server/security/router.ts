import type { IncomingMessage, ServerResponse } from "node:http";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { readLimitedJsonBody } from "../api/body";
import { requireAdminContext } from "../backups/auth";
import { ApiError, toApiError } from "../backups/errors";
import { parseBearerToken } from "../backups/utils";
import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import { requireSuperAdminContext } from "../migrations/auth";
import { applyCorsHeaders } from "../bootstrap/cors";
import { serverSupabaseUrl } from "../bootstrap/supabase-url";
import type { BootstrapRuntimeConfig } from "../bootstrap/types";
import { claimRateLimit } from "../lib/rateLimit";
import { writeRateLimitExceededResponse } from "../lib/rateLimitResponse";

function writeJson(req: IncomingMessage, res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  applyCorsHeaders(req, res);
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

function normalizePath(req: IncomingMessage): string {
  const url = req.url ?? "/";
  return new URL(url, "http://localhost").pathname;
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, "validation_error", `Brak pola ${field}.`);
  }
  return value.trim();
}

function createCallerClient(req: IncomingMessage, runtimeConfig: BootstrapRuntimeConfig): SupabaseClient {
  const token = parseBearerToken(req.headers.authorization);
  if (!token) {
    throw new ApiError(401, "unauthorized", "Brak tokenu autoryzacji.");
  }

  return createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.anon_key, {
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
}

function createServiceClient(runtimeConfig: BootstrapRuntimeConfig): SupabaseClient {
  return createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.service_role_key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function stringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string" && item.trim())) {
    throw new ApiError(400, "validation_error", `Pole ${field} musi być niepustą listą tekstów.`);
  }
  return value.map((item) => item.trim());
}

async function enforceSecurityMutationRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  auth: { serviceClient: SupabaseClient; userId: string },
  bucket: string,
): Promise<boolean> {
  const { allowed, retryAfterSeconds } = await claimRateLimit(auth.serviceClient, {
    bucket,
    key: `user:${auth.userId}`,
    windowSeconds: 60,
    maxRequests: 30,
  });

  if (!allowed) {
    writeRateLimitExceededResponse(
      req,
      res,
      retryAfterSeconds,
      `Zbyt wiele zmian ustawień bezpieczeństwa. Spróbuj ponownie za ${retryAfterSeconds} s.`,
    );
    return false;
  }

  return true;
}

export async function handleSecuritySettingsApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = normalizePath(req);
  if (!path.startsWith("/api/security")) {
    return false;
  }

  if (req.method === "OPTIONS") {
    writeJson(req, res, 200, { ok: true });
    return true;
  }

  try {
    if (req.method === "GET" && path === "/api/security/maintenance") {
      const runtimeConfig = await new RuntimeConfigStore().load();
      if (!runtimeConfig) {
        throw new ApiError(503, "missing_runtime_config", "Brak aktywnej konfiguracji runtime.");
      }

      const serviceClient = createServiceClient(runtimeConfig);
      const { data, error } = await serviceClient
        .from("app_settings")
        .select("value")
        .eq("key", "maintenance_mode")
        .maybeSingle();

      if (error) {
        throw new ApiError(500, "maintenance_read_failed", error.message);
      }

      const value = data?.value;
      if (value && typeof value === "object") {
        writeJson(req, res, 200, value);
        return true;
      }

      writeJson(req, res, 200, { enabled: false, message: "" });
      return true;
    }

    const webhookMatch = path.match(/^\/api\/security\/webhooks(?:\/([^/]+))?$/);
    if (webhookMatch && ["POST", "PATCH", "DELETE"].includes(req.method ?? "")) {
      const auth = await requireSuperAdminContext(req);
      const callerClient = createCallerClient(req, auth.runtimeConfig);
      const webhookId = webhookMatch[1];

      if (req.method === "POST" && !webhookId) {
        if (!(await enforceSecurityMutationRateLimit(req, res, auth, "security.webhooks.create"))) {
          return true;
        }
        const body = await readLimitedJsonBody(req);
        const { error } = await callerClient.from("webhooks").insert({
          name: requiredString(body.name, "name"),
          url: requiredString(body.url, "url"),
          secret_ref: typeof body.secret_ref === "string" ? body.secret_ref.trim() : "",
          events: stringArray(body.events, "events"),
          is_active: body.is_active !== false,
          created_by: auth.userId,
        });
        if (error) throw new ApiError(400, "webhook_create_failed", error.message);
        writeJson(req, res, 200, { success: true });
        return true;
      }

      if (!webhookId) {
        writeJson(req, res, 404, { error: "Brak identyfikatora webhooka.", code: "not_found" });
        return true;
      }

      if (req.method === "PATCH") {
        if (!(await enforceSecurityMutationRateLimit(req, res, auth, "security.webhooks.update"))) {
          return true;
        }
        const body = await readLimitedJsonBody(req);
        const payload: Record<string, unknown> = {};
        if ("name" in body) payload.name = requiredString(body.name, "name");
        if ("url" in body) payload.url = requiredString(body.url, "url");
        if ("events" in body) payload.events = stringArray(body.events, "events");
        if ("is_active" in body) payload.is_active = body.is_active === true;
        if (typeof body.secret_ref === "string" && body.secret_ref.trim()) {
          payload.secret_ref = body.secret_ref.trim();
        }

        const { error } = await callerClient.from("webhooks").update(payload).eq("id", webhookId);
        if (error) throw new ApiError(400, "webhook_update_failed", error.message);
        writeJson(req, res, 200, { success: true });
        return true;
      }

      if (req.method === "DELETE") {
        if (!(await enforceSecurityMutationRateLimit(req, res, auth, "security.webhooks.delete"))) {
          return true;
        }
        const { error } = await callerClient.from("webhooks").delete().eq("id", webhookId);
        if (error) throw new ApiError(400, "webhook_delete_failed", error.message);
        writeJson(req, res, 200, { success: true });
        return true;
      }
    }

    const webhookToggleMatch = path.match(/^\/api\/security\/webhooks\/([^/]+)\/toggle$/);
    if (req.method === "POST" && webhookToggleMatch) {
      const auth = await requireSuperAdminContext(req);
      const callerClient = createCallerClient(req, auth.runtimeConfig);
      if (!(await enforceSecurityMutationRateLimit(req, res, auth, "security.webhooks.toggle"))) {
        return true;
      }
      const body = await readLimitedJsonBody(req);
      const { error } = await callerClient
        .from("webhooks")
        .update({ is_active: body.is_active === true })
        .eq("id", webhookToggleMatch[1]);
      if (error) throw new ApiError(400, "webhook_toggle_failed", error.message);
      writeJson(req, res, 200, { success: true });
      return true;
    }

    const providerToggleMatch = path.match(/^\/api\/security\/auth-providers\/([^/]+)\/toggle$/);
    if (req.method === "POST" && providerToggleMatch) {
      const auth = await requireSuperAdminContext(req);
      const callerClient = createCallerClient(req, auth.runtimeConfig);
      if (!(await enforceSecurityMutationRateLimit(req, res, auth, "security.auth_providers.toggle"))) {
        return true;
      }
      const body = await readLimitedJsonBody(req);
      const { error } = await callerClient
        .from("auth_providers")
        .update({ is_enabled: body.is_enabled === true })
        .eq("id", providerToggleMatch[1]);
      if (error) throw new ApiError(400, "auth_provider_toggle_failed", error.message);
      writeJson(req, res, 200, { success: true });
      return true;
    }

    if (req.method === "POST" && path === "/api/security/mfa") {
      const auth = await requireSuperAdminContext(req);
      const callerClient = createCallerClient(req, auth.runtimeConfig);
      if (!(await enforceSecurityMutationRateLimit(req, res, auth, "security.mfa.update"))) {
        return true;
      }
      const body = await readLimitedJsonBody(req);
      const key = requiredString(body.key, "key");
      if (!["mfa_enabled", "mfa_enforced_for_admins", "mfa_enforced_for_all"].includes(key)) {
        throw new ApiError(400, "validation_error", "Nieobsługiwane ustawienie MFA.");
      }

      const { error } = await callerClient
        .from("app_settings")
        .upsert(
          { key, value: body.value === true, description: String(body.description ?? "") },
          { onConflict: "key" },
        );
      if (error) throw new ApiError(400, "mfa_setting_update_failed", error.message);
      writeJson(req, res, 200, { success: true });
      return true;
    }

    if (req.method === "POST" && path === "/api/security/maintenance") {
      const auth = await requireAdminContext(req);
      const callerClient = createCallerClient(req, auth.runtimeConfig);
      if (!(await enforceSecurityMutationRateLimit(req, res, auth, "security.maintenance.update"))) {
        return true;
      }
      const body = await readLimitedJsonBody(req);
      const value = {
        enabled: body.enabled === true,
        message: typeof body.message === "string" ? body.message : "",
      };

      const { error } = await callerClient
        .from("app_settings")
        .upsert(
          { key: "maintenance_mode", value, description: "Maintenance mode configuration" },
          { onConflict: "key" },
        );
      if (error) throw new ApiError(400, "maintenance_update_failed", error.message);
      writeJson(req, res, 200, { success: true });
      return true;
    }

    if (req.method === "POST" && path === "/api/security/role-permissions/toggle") {
      const auth = await requireSuperAdminContext(req);
      const callerClient = createCallerClient(req, auth.runtimeConfig);
      if (!(await enforceSecurityMutationRateLimit(req, res, auth, "security.role_permissions.toggle"))) {
        return true;
      }
      const body = await readLimitedJsonBody(req);
      const role = requiredString(body.role, "role");
      const permissionId = requiredString(body.permission_id, "permission_id");
      if (role === "super_admin") {
        throw new ApiError(400, "invalid_role", "Nie można modyfikować uprawnień super_admin.");
      }

      const query = callerClient.from("role_permissions").delete().eq("role", role).eq("permission_id", permissionId);

      const { error } =
        body.enabled === true
          ? await callerClient.from("role_permissions").insert({ role, permission_id: permissionId })
          : await query;

      if (error) throw new ApiError(400, "role_permission_update_failed", error.message);
      writeJson(req, res, 200, { success: true });
      return true;
    }

    writeJson(req, res, 404, { error: "Nie znaleziono endpointu security.", code: "not_found" });
    return true;
  } catch (error: unknown) {
    const apiError = toApiError(error);
    writeJson(req, res, apiError.status, {
      error: apiError.message,
      code: apiError.code,
    });
    return true;
  }
}
