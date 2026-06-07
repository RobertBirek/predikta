import type { IncomingMessage, ServerResponse } from "node:http";

import { createClient } from "@supabase/supabase-js";

import { applyCorsHeaders } from "./cors";
import { RuntimeConfigStore } from "./runtime-config-store";
import { BootstrapService } from "./service";
import { serverSupabaseUrl } from "./supabase-url";
import type {
  BootstrapConnectionInput,
  BootstrapInitializeRequest,
  BootstrapStatusResponse,
  BootstrapTestConnectionResponse,
} from "./types";

const bootstrapService = new BootstrapService();
const runtimeConfigStore = new RuntimeConfigStore();

// Rate limiter for unauthenticated bootstrap endpoints (pre-setup phase only)
const setupRateLimit = new Map<string, { count: number; resetAt: number }>();
function checkSetupRateLimit(ip: string, maxRequests = 10, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = setupRateLimit.get(ip);
  if (entry && now < entry.resetAt) {
    if (entry.count >= maxRequests) return false;
    entry.count++;
  } else {
    setupRateLimit.set(ip, { count: 1, resetAt: now + windowMs });
  }
  return true;
}

type JsonBody = Record<string, unknown>;

/**
 * After initial setup, the bootstrap endpoints become a privileged
 * surface: an unauthenticated caller could otherwise overwrite the
 * server's runtime config or assign themselves super_admin. We require
 * the caller to present a Supabase JWT belonging to a super_admin of
 * the currently configured project.
 */
async function isCallerSuperAdmin(req: IncomingMessage): Promise<boolean> {
  const authHeader = req.headers["authorization"];
  if (typeof authHeader !== "string" || !authHeader.toLowerCase().startsWith("bearer ")) {
    return false;
  }

  let config;
  try {
    config = await runtimeConfigStore.load();
  } catch {
    return false;
  }
  if (!config) {
    return false;
  }

  try {
    const apiUrl = serverSupabaseUrl(config);
    const callerClient = createClient(apiUrl, config.anon_key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error,
    } = await callerClient.auth.getUser();
    if (error || !user) {
      return false;
    }

    const adminClient = createClient(apiUrl, config.service_role_key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: roles, error: rolesErr } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "super_admin")
      .limit(1);

    return !rolesErr && (roles?.length ?? 0) > 0;
  } catch {
    return false;
  }
}

function writeJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

async function readJson(req: IncomingMessage): Promise<JsonBody> {
  const chunks: Buffer[] = [];

  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  if (chunks.length === 0) {
    return {};
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) {
    return {};
  }

  try {
    return JSON.parse(raw) as JsonBody;
  } catch {
    throw new Error("Nieprawidłowy format JSON w ciele żądania.");
  }
}

function normalizePath(req: IncomingMessage): string {
  const url = req.url ?? "/";
  return new URL(url, "http://localhost").pathname;
}

function toStatusCode(response: { success?: boolean; issues?: Array<{ code: string }> }): number {
  if (response.success === true) {
    return 200;
  }

  if (response.issues?.some((issue) => issue.code === "validation_error" || issue.code === "invalid_supabase_url" || issue.code === "invalid_anon_key" || issue.code === "invalid_service_role_key")) {
    return 400;
  }

  if (response.issues?.some((issue) => issue.code === "invalid_credentials")) {
    return 401;
  }

  if (response.issues?.some((issue) => issue.code === "schema_version_incompatible")) {
    return 409;
  }

  return 400;
}

export async function handleBootstrapApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = normalizePath(req);

  if (!path.startsWith("/api/bootstrap")) {
    return false;
  }

  if (req.method === "OPTIONS") {
      applyCorsHeaders(req, res);
      writeJson(res, 200, { ok: true });
      return true;
  }

  try {
    if (req.method === "GET" && path === "/api/bootstrap/status") {
      const result: BootstrapStatusResponse = await bootstrapService.getStatus();
      applyCorsHeaders(req, res);
      writeJson(res, 200, result);
      return true;
    }

    // Once the runtime config exists, /test-connection and /initialize
    // become privileged operations and require a super_admin JWT. Before
    // initial setup (no config yet) they remain open so the setup wizard
    // can complete the first-run bootstrap.
    let configExists = false;
    try {
      configExists = (await runtimeConfigStore.load()) !== null;
    } catch {
      configExists = true; // fail closed if the store is unreadable
    }

    if (req.method === "POST" && path === "/api/bootstrap/test-connection") {
      if (configExists && !(await isCallerSuperAdmin(req))) {
        applyCorsHeaders(req, res);
        writeJson(res, 403, { error: "Wymagane uprawnienia super_admin." });
        return true;
      }
      if (!configExists) {
        const ip = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ?? "unknown";
        if (!checkSetupRateLimit(ip)) {
          applyCorsHeaders(req, res);
          writeJson(res, 429, { error: "Zbyt wiele prób. Spróbuj ponownie za chwilę." });
          return true;
        }
      }
      const body = await readJson(req);
      const result: BootstrapTestConnectionResponse = await bootstrapService.testConnection(
        body as Partial<BootstrapConnectionInput>,
      );
      applyCorsHeaders(req, res);
      writeJson(res, toStatusCode(result), result);
      return true;
    }

    if (req.method === "POST" && path === "/api/bootstrap/initialize") {
      if (configExists) {
        // Re-initialization is forbidden: it would overwrite the runtime
        // config (Supabase URL + service role key) and could be used to
        // assign an attacker super_admin via admin_user_id.
        if (!(await isCallerSuperAdmin(req))) {
          applyCorsHeaders(req, res);
          writeJson(res, 403, {
            error: "Aplikacja jest juz zainicjalizowana. Re-inicjalizacja wymaga uprawnien super_admin.",
          });
          return true;
        }
      }
      const body = await readJson(req) as BootstrapInitializeRequest;

      // Prevent privilege escalation: the admin_user_id assigned the
      // super_admin role must match the authenticated caller (when one
      // is present). On first-run setup (no config yet) this is the
      // freshly-signed-up wizard user, identified client-side.
      if (configExists) {
        // Re-init by an existing super_admin: do not allow promoting an
        // arbitrary other user via this endpoint.
        body.admin_user_id = undefined;
      }

      const result = await bootstrapService.initialize(body);
      applyCorsHeaders(req, res);
      writeJson(res, toStatusCode(result), result);
      return true;
    }

    applyCorsHeaders(req, res);
    writeJson(res, 404, { error: "Nie znaleziono endpointu bootstrap." });
    return true;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Nieznany błąd endpointu bootstrap.";
    applyCorsHeaders(req, res);
    writeJson(res, 500, {
      error: message,
    });
    return true;
  }
}

export function createBootstrapApiMiddleware() {
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    handleBootstrapApiRequest(req, res)
      .then((handled) => {
        if (!handled) {
          next();
        }
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Nieznany błąd middleware bootstrap.";
        applyCorsHeaders(req, res);
        writeJson(res, 500, { error: message });
      });
  };
}
