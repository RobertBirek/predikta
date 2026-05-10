import type { IncomingMessage, ServerResponse } from "node:http";

import { createClient } from "@supabase/supabase-js";

import { CORS_HEADERS } from "./constants";
import { RuntimeConfigStore } from "./runtime-config-store";
import { BootstrapService } from "./service";
import type {
  BootstrapConnectionInput,
  BootstrapInitializeRequest,
  BootstrapStatusResponse,
  BootstrapTestConnectionResponse,
} from "./types";

const bootstrapService = new BootstrapService();
const runtimeConfigStore = new RuntimeConfigStore();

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
    const callerClient = createClient(config.supabase_url, config.anon_key, {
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

    const adminClient = createClient(config.supabase_url, config.service_role_key, {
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
  Object.entries(CORS_HEADERS).forEach(([key, value]) => res.setHeader(key, value));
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

  return JSON.parse(raw) as JsonBody;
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
    writeJson(res, 200, { ok: true });
    return true;
  }

  try {
    if (req.method === "GET" && path === "/api/bootstrap/status") {
      const result: BootstrapStatusResponse = await bootstrapService.getStatus();
      writeJson(res, 200, result);
      return true;
    }

    if (req.method === "POST" && path === "/api/bootstrap/test-connection") {
      const body = await readJson(req);
      const result: BootstrapTestConnectionResponse = await bootstrapService.testConnection(
        body as Partial<BootstrapConnectionInput>,
      );
      writeJson(res, toStatusCode(result), result);
      return true;
    }

    if (req.method === "POST" && path === "/api/bootstrap/initialize") {
      const body = await readJson(req);
      const result = await bootstrapService.initialize(body as BootstrapInitializeRequest);
      writeJson(res, toStatusCode(result), result);
      return true;
    }

    writeJson(res, 404, { error: "Nie znaleziono endpointu bootstrap." });
    return true;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Nieznany błąd endpointu bootstrap.";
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
        writeJson(res, 500, { error: message });
      });
  };
}
