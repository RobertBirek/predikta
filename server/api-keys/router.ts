import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash, randomBytes } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { readLimitedJsonBody, type JsonBody } from "../api/body";
import { applyCorsHeaders } from "../bootstrap/cors";
import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import { serverSupabaseUrl } from "../bootstrap/supabase-url";
import type { BootstrapRuntimeConfig } from "../bootstrap/types";
import { ApiError, toApiError } from "../backups/errors";
import { parseBearerToken } from "../backups/utils";
import { claimRateLimit } from "../lib/rateLimit";
import { writeRateLimitExceededResponse } from "../lib/rateLimitResponse";

type ApiKeyScope = "read" | "write" | "admin";

type AuthContext = {
  userId: string;
  runtimeConfig: BootstrapRuntimeConfig;
  serviceClient: SupabaseClient;
};

const ALLOWED_SCOPES = new Set<ApiKeyScope>(["read", "write", "admin"]);

function normalizePath(req: IncomingMessage): string {
  return new URL(req.url ?? "/", "http://localhost").pathname;
}

function writeJson(req: IncomingMessage, res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  applyCorsHeaders(req, res);
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, "validation_error", `Brak pola ${field}.`);
  }
  return value.trim();
}

function normalizeScopes(value: unknown): ApiKeyScope[] {
  if (!Array.isArray(value)) {
    return ["read"];
  }

  const scopes = [...new Set(value.map((scope) => String(scope).trim()))];
  if (scopes.length === 0 || scopes.some((scope): scope is string => !ALLOWED_SCOPES.has(scope as ApiKeyScope))) {
    throw new ApiError(400, "validation_error", "Scope klucza API musi zawierać read, write lub admin.");
  }

  return scopes as ApiKeyScope[];
}

function normalizeExpiresAt(value: unknown): string | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value !== "string") {
    throw new ApiError(400, "validation_error", "expires_at musi być tekstową datą ISO albo null.");
  }

  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new ApiError(400, "validation_error", "expires_at musi być poprawną datą.");
  }
  return date.toISOString();
}

function createServiceClient(runtimeConfig: BootstrapRuntimeConfig): SupabaseClient {
  return createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.service_role_key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function loadRuntimeConfig(): Promise<BootstrapRuntimeConfig> {
  const runtimeConfig = await new RuntimeConfigStore().load();
  if (!runtimeConfig) {
    throw new ApiError(503, "missing_runtime_config", "Brak aktywnej konfiguracji runtime.");
  }
  return runtimeConfig;
}

async function requireUserContext(req: IncomingMessage): Promise<AuthContext> {
  const token = parseBearerToken(req.headers.authorization);
  if (!token) {
    throw new ApiError(401, "unauthorized", "Brak tokenu autoryzacji.");
  }

  const runtimeConfig = await loadRuntimeConfig();
  const authClient = createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.anon_key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await authClient.auth.getUser();
  if (error || !data.user) {
    throw new ApiError(401, "unauthorized", "Nieprawidłowy token autoryzacji.");
  }

  return {
    userId: data.user.id,
    runtimeConfig,
    serviceClient: createServiceClient(runtimeConfig),
  };
}

async function hasApiKeysManage(serviceClient: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await serviceClient.rpc("has_permission", {
    _user_id: userId,
    _permission: "api.keys.manage",
  });
  if (error) throw new ApiError(500, "permission_check_failed", "Nie udało się sprawdzić uprawnień.");
  return data === true;
}

async function enforceApiKeyMutationRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  serviceClient: SupabaseClient,
  userId: string,
  bucket: string,
): Promise<boolean> {
  const { allowed, retryAfterSeconds } = await claimRateLimit(serviceClient, {
    bucket,
    key: `user:${userId}`,
    windowSeconds: 60,
    maxRequests: 20,
  });

  if (!allowed) {
    writeRateLimitExceededResponse(
      req,
      res,
      retryAfterSeconds,
      `Zbyt wiele zmian kluczy API. Spróbuj ponownie za ${retryAfterSeconds} s.`,
    );
    return false;
  }

  return true;
}

async function requireApiKeyAccess(input: {
  serviceClient: SupabaseClient;
  actorUserId: string;
  apiKeyId: string;
  manage?: boolean;
}): Promise<{ key: { owner_user_id: string }; canManage: boolean }> {
  const canManage = await hasApiKeysManage(input.serviceClient, input.actorUserId);
  const { data, error } = await input.serviceClient
    .from("api_keys")
    .select("owner_user_id")
    .eq("id", input.apiKeyId)
    .maybeSingle();
  if (error) throw new ApiError(500, "api_key_read_failed", "Nie udało się odczytać klucza API.");
  if (!data) throw new ApiError(404, "api_key_not_found", "Nie znaleziono klucza API.");
  if (data.owner_user_id !== input.actorUserId && !canManage) {
    throw new ApiError(403, "forbidden", "Brak uprawnień do tego klucza API.");
  }
  if (input.manage && !canManage) {
    throw new ApiError(403, "forbidden", "Operacja wymaga uprawnienia api.keys.manage.");
  }
  return { key: data as { owner_user_id: string }, canManage };
}

function assertAllowedScopes(scopes: ApiKeyScope[], canManage: boolean): void {
  if (scopes.includes("admin") && !canManage) {
    throw new ApiError(403, "admin_scope_forbidden", "Scope admin wymaga uprawnienia api.keys.manage.");
  }
}

function createCallerClient(req: IncomingMessage, runtimeConfig: BootstrapRuntimeConfig): SupabaseClient {
  const token = parseBearerToken(req.headers.authorization);
  if (!token) {
    throw new ApiError(401, "unauthorized", "Brak tokenu autoryzacji.");
  }

  return createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.anon_key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

function generateApiKey(): string {
  return `ac_${randomBytes(32).toString("base64url")}`;
}

function hashApiKey(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function keyFromRequest(req: IncomingMessage, body: JsonBody): string {
  const explicitHeader = req.headers["x-admincore-api-key"];
  const headerValue = Array.isArray(explicitHeader) ? explicitHeader[0] : explicitHeader;
  if (typeof headerValue === "string" && headerValue.trim()) {
    return headerValue.trim();
  }

  const bearer = parseBearerToken(req.headers.authorization);
  if (bearer) {
    return bearer;
  }

  return requiredString(body.api_key, "api_key");
}

function isExpired(expiresAt: unknown): boolean {
  return typeof expiresAt === "string" && new Date(expiresAt).getTime() <= Date.now();
}

async function listApiKeys(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const auth = await requireUserContext(req);
  const callerClient = createCallerClient(req, auth.runtimeConfig);
  const { data, error } = await callerClient
    .from("api_keys")
    .select("id, owner_user_id, name, key_prefix, scopes, is_active, expires_at, last_used_at, revoked_at, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (error) throw new ApiError(400, "api_keys_read_failed", error.message);
  writeJson(req, res, 200, { api_keys: data ?? [] });
}

async function createApiKey(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const auth = await requireUserContext(req);
  const canManage = await hasApiKeysManage(auth.serviceClient, auth.userId);
  if (!(await enforceApiKeyMutationRateLimit(req, res, auth.serviceClient, auth.userId, "api.keys.create"))) {
    return;
  }
  const body = await readLimitedJsonBody(req);
  const apiKey = generateApiKey();
  const ownerUserId = typeof body.owner_user_id === "string" && body.owner_user_id.trim()
    ? body.owner_user_id.trim()
    : auth.userId;
  if (ownerUserId !== auth.userId && !canManage) {
    throw new ApiError(403, "forbidden", "Tworzenie klucza dla innego użytkownika wymaga api.keys.manage.");
  }
  const scopes = normalizeScopes(body.scopes);
  assertAllowedScopes(scopes, canManage);

  const payload = {
    owner_user_id: ownerUserId,
    name: requiredString(body.name, "name"),
    key_prefix: apiKey.slice(0, 12),
    key_hash: hashApiKey(apiKey),
    scopes,
    is_active: body.is_active !== false,
    expires_at: normalizeExpiresAt(body.expires_at),
    created_by: auth.userId,
  };

  const { data, error } = await auth.serviceClient
    .from("api_keys")
    .insert(payload)
    .select("id, owner_user_id, name, key_prefix, scopes, is_active, expires_at, last_used_at, revoked_at, created_at, updated_at")
    .single();

  if (error) throw new ApiError(400, "api_key_create_failed", error.message);
  writeJson(req, res, 201, { api_key: data, secret: apiKey });
}

async function updateApiKey(req: IncomingMessage, res: ServerResponse, apiKeyId: string): Promise<void> {
  const auth = await requireUserContext(req);
  const { canManage } = await requireApiKeyAccess({ serviceClient: auth.serviceClient, actorUserId: auth.userId, apiKeyId });
  if (!(await enforceApiKeyMutationRateLimit(req, res, auth.serviceClient, auth.userId, "api.keys.update"))) {
    return;
  }
  const body = await readLimitedJsonBody(req);
  const payload: Record<string, unknown> = {};

  if ("name" in body) payload.name = requiredString(body.name, "name");
  if ("scopes" in body) {
    const scopes = normalizeScopes(body.scopes);
    assertAllowedScopes(scopes, canManage);
    payload.scopes = scopes;
  }
  if ("is_active" in body) payload.is_active = body.is_active === true;
  if ("expires_at" in body) payload.expires_at = normalizeExpiresAt(body.expires_at);

  const { data, error } = await auth.serviceClient
    .from("api_keys")
    .update(payload)
    .eq("id", apiKeyId)
    .select("id, owner_user_id, name, key_prefix, scopes, is_active, expires_at, last_used_at, revoked_at, created_at, updated_at")
    .single();

  if (error) throw new ApiError(400, "api_key_update_failed", error.message);
  writeJson(req, res, 200, { api_key: data });
}

async function rotateApiKey(req: IncomingMessage, res: ServerResponse, apiKeyId: string): Promise<void> {
  const auth = await requireUserContext(req);
  await requireApiKeyAccess({ serviceClient: auth.serviceClient, actorUserId: auth.userId, apiKeyId });
  if (!(await enforceApiKeyMutationRateLimit(req, res, auth.serviceClient, auth.userId, "api.keys.rotate"))) {
    return;
  }
  const apiKey = generateApiKey();
  const { data, error } = await auth.serviceClient
    .from("api_keys")
    .update({
      key_prefix: apiKey.slice(0, 12),
      key_hash: hashApiKey(apiKey),
      last_used_at: null,
      revoked_at: null,
      is_active: true,
    })
    .eq("id", apiKeyId)
    .select("id, owner_user_id, name, key_prefix, scopes, is_active, expires_at, last_used_at, revoked_at, created_at, updated_at")
    .single();

  if (error) throw new ApiError(400, "api_key_rotate_failed", error.message);
  writeJson(req, res, 200, { api_key: data, secret: apiKey });
}

async function revokeApiKey(req: IncomingMessage, res: ServerResponse, apiKeyId: string): Promise<void> {
  const auth = await requireUserContext(req);
  await requireApiKeyAccess({ serviceClient: auth.serviceClient, actorUserId: auth.userId, apiKeyId });
  if (!(await enforceApiKeyMutationRateLimit(req, res, auth.serviceClient, auth.userId, "api.keys.revoke"))) {
    return;
  }
  const { data, error } = await auth.serviceClient
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString(), is_active: false })
    .eq("id", apiKeyId)
    .select("id, owner_user_id, name, key_prefix, scopes, is_active, expires_at, last_used_at, revoked_at, created_at, updated_at")
    .single();

  if (error) throw new ApiError(400, "api_key_revoke_failed", error.message);
  writeJson(req, res, 200, { api_key: data });
}

async function verifyApiKey(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const runtimeConfig = await loadRuntimeConfig();
  const serviceClient = createServiceClient(runtimeConfig);
  const body = await readLimitedJsonBody(req);
  const suppliedKey = keyFromRequest(req, body);
  const keyHash = hashApiKey(suppliedKey);

  const { data, error } = await serviceClient
    .from("api_keys")
    .select("id, owner_user_id, key_prefix, scopes, is_active, expires_at, revoked_at")
    .eq("key_hash", keyHash)
    .maybeSingle();

  if (error) throw new ApiError(500, "api_key_verify_failed", error.message);
  if (!data || data.revoked_at || data.is_active !== true || isExpired(data.expires_at)) {
    writeJson(req, res, 200, { valid: false });
    return;
  }

  await serviceClient
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", data.id);

  writeJson(req, res, 200, {
    valid: true,
    key_id: data.id,
    owner_user_id: data.owner_user_id,
    key_prefix: data.key_prefix,
    scopes: data.scopes,
  });
}

export async function handleApiKeysRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = normalizePath(req);
  if (!path.startsWith("/api/api-keys")) {
    return false;
  }

  if (req.method === "OPTIONS") {
    writeJson(req, res, 200, { ok: true });
    return true;
  }

  try {
    if (req.method === "POST" && path === "/api/api-keys/verify") {
      await verifyApiKey(req, res);
      return true;
    }

    if (req.method === "GET" && path === "/api/api-keys") {
      await listApiKeys(req, res);
      return true;
    }

    if (req.method === "POST" && path === "/api/api-keys") {
      await createApiKey(req, res);
      return true;
    }

    const rotateMatch = path.match(/^\/api\/api-keys\/([^/]+)\/rotate$/);
    if (req.method === "POST" && rotateMatch) {
      await rotateApiKey(req, res, rotateMatch[1]);
      return true;
    }

    const keyMatch = path.match(/^\/api\/api-keys\/([^/]+)$/);
    if (keyMatch && req.method === "PATCH") {
      await updateApiKey(req, res, keyMatch[1]);
      return true;
    }

    if (keyMatch && req.method === "DELETE") {
      await revokeApiKey(req, res, keyMatch[1]);
      return true;
    }

    writeJson(req, res, 404, { error: "Nie znaleziono endpointu kluczy API.", code: "not_found" });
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
