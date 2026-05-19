import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";
import { corsPreflight, jsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient } from "../_shared/supabaseAdmin.ts";
import { AuthError, requireAuthenticatedUser } from "../_shared/auth.ts";

// ─── Permission check ────────────────────────────────────────────────────────

async function requirePermission(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  permission: string,
): Promise<void> {
  const { data, error } = await serviceClient.rpc("has_permission" as never, {
    _user_id: userId,
    _permission: permission,
  } as never);
  if (error || !data) {
    throw new AuthError("Forbidden — brak uprawnienia: " + permission, 403);
  }
}

// ─── Secret redaction ────────────────────────────────────────────────────────

const REDACTED_KEYS = new Set(["api_key", "secret", "password", "token", "key"]);

function redactSecrets(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k,
      REDACTED_KEYS.has(k.toLowerCase()) ? "[REDACTED]" : v,
    ]),
  );
}

// ─── Audit log ───────────────────────────────────────────────────────────────

async function writeAudit(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  action: string,
  entityId: string | null,
  details: Record<string, unknown>,
): Promise<void> {
  try {
    await serviceClient.rpc("log_audit_event" as never, {
      _action: action,
      _entity_type: "ai_provider",
      _entity_id: entityId,
      _details: redactSecrets(details),
      _ip_address: null,
    } as never);
  } catch {
    // Audit failures must never block the main operation
  }
}

// ─── Sync job helpers ────────────────────────────────────────────────────────

async function startSyncJob(
  serviceClient: ReturnType<typeof createServiceClient>,
  providerId: string | null,
  jobType: string,
  userId: string,
): Promise<string | null> {
  const { data, error } = await serviceClient
    .from("ai_provider_sync_jobs")
    .insert({
      provider_id: providerId,
      job_type: jobType,
      status: "running",
      started_at: new Date().toISOString(),
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) return null;
  return data?.id ?? null;
}

async function finishSyncJob(
  serviceClient: ReturnType<typeof createServiceClient>,
  jobId: string | null,
  status: "success" | "failed" | "partial",
  result: Record<string, unknown>,
  errorCode?: string,
  errorMessage?: string,
): Promise<void> {
  if (!jobId) return;
  await serviceClient
    .from("ai_provider_sync_jobs")
    .update({
      status,
      finished_at: new Date().toISOString(),
      error_code: errorCode ?? null,
      error_message: errorMessage ?? null,
      result,
    })
    .eq("id", jobId);
}

// ─── Provider adapters ───────────────────────────────────────────────────────

interface ProviderConfig {
  provider_type: string;
  base_url?: string | null;
  api_key?: string | null;
  region?: string | null;
  azure_deployment_name?: string | null;
}

interface ConnectionResult {
  success: boolean;
  status: string;
  latency_ms: number | null;
  provider_account_info?: Record<string, unknown> | null;
  error_code?: string | null;
  error_message?: string | null;
}

interface NormalizedModel {
  model_id: string;
  display_name: string;
  lifecycle_status: string;
  modalities: string[];
  capabilities: Record<string, unknown>;
  context_window: number | null;
  max_output_tokens: number | null;
  supports_tools: boolean;
  supports_json: boolean;
  supports_vision: boolean;
}

// OpenAI-compatible: /v1/models endpoint
async function openaiTestConnection(cfg: ProviderConfig): Promise<ConnectionResult> {
  const base = cfg.base_url ?? "https://api.openai.com";
  const start = Date.now();
  try {
    const res = await fetch(`${base}/v1/models`, {
      headers: { Authorization: `Bearer ${cfg.api_key ?? ""}` },
      signal: AbortSignal.timeout(10_000),
    });
    const latency_ms = Date.now() - start;
    if (res.status === 401 || res.status === 403) {
      return { success: false, status: "auth_failed", latency_ms, error_code: `http_${res.status}`, error_message: "API key invalid or missing" };
    }
    if (!res.ok) {
      return { success: false, status: "degraded", latency_ms, error_code: `http_${res.status}`, error_message: res.statusText };
    }
    return { success: true, status: "connected", latency_ms };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, status: "degraded", latency_ms: Date.now() - start, error_code: "network_error", error_message: msg };
  }
}

async function openaiListModels(cfg: ProviderConfig): Promise<NormalizedModel[]> {
  const base = cfg.base_url ?? "https://api.openai.com";
  const res = await fetch(`${base}/v1/models`, {
    headers: { Authorization: `Bearer ${cfg.api_key ?? ""}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  const json = await res.json() as { data?: Array<{ id: string; owned_by?: string }> };
  return (json.data ?? []).map((m) => ({
    model_id: m.id,
    display_name: m.id,
    lifecycle_status: "active",
    modalities: ["text"],
    capabilities: { owned_by: m.owned_by ?? "" },
    context_window: null,
    max_output_tokens: null,
    supports_tools: false,
    supports_json: false,
    supports_vision: m.id.includes("vision") || m.id.includes("gpt-4o"),
  }));
}

// Anthropic: /v1/models endpoint
async function anthropicTestConnection(cfg: ProviderConfig): Promise<ConnectionResult> {
  const base = cfg.base_url ?? "https://api.anthropic.com";
  const start = Date.now();
  try {
    const res = await fetch(`${base}/v1/models`, {
      headers: { "x-api-key": cfg.api_key ?? "", "anthropic-version": "2023-06-01" },
      signal: AbortSignal.timeout(10_000),
    });
    const latency_ms = Date.now() - start;
    if (res.status === 401 || res.status === 403) {
      return { success: false, status: "auth_failed", latency_ms, error_code: `http_${res.status}`, error_message: "API key invalid" };
    }
    if (!res.ok) {
      return { success: false, status: "degraded", latency_ms, error_code: `http_${res.status}`, error_message: res.statusText };
    }
    return { success: true, status: "connected", latency_ms };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, status: "degraded", latency_ms: Date.now() - start, error_code: "network_error", error_message: msg };
  }
}

async function anthropicListModels(cfg: ProviderConfig): Promise<NormalizedModel[]> {
  const base = cfg.base_url ?? "https://api.anthropic.com";
  const res = await fetch(`${base}/v1/models`, {
    headers: { "x-api-key": cfg.api_key ?? "", "anthropic-version": "2023-06-01" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  const json = await res.json() as { data?: Array<{ id: string; display_name?: string; created_at?: string }> };
  return (json.data ?? []).map((m) => ({
    model_id: m.id,
    display_name: m.display_name ?? m.id,
    lifecycle_status: "active",
    modalities: ["text"],
    capabilities: {},
    context_window: null,
    max_output_tokens: null,
    supports_tools: true,
    supports_json: true,
    supports_vision: m.id.includes("claude-3"),
  }));
}

// Google: /v1/models endpoint
async function googleTestConnection(cfg: ProviderConfig): Promise<ConnectionResult> {
  const base = cfg.base_url ?? "https://generativelanguage.googleapis.com";
  const start = Date.now();
  try {
    const res = await fetch(`${base}/v1/models?key=${cfg.api_key ?? ""}`, {
      signal: AbortSignal.timeout(10_000),
    });
    const latency_ms = Date.now() - start;
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return { success: false, status: "auth_failed", latency_ms, error_code: `http_${res.status}`, error_message: "API key invalid" };
    }
    if (!res.ok) {
      return { success: false, status: "degraded", latency_ms, error_code: `http_${res.status}`, error_message: res.statusText };
    }
    return { success: true, status: "connected", latency_ms };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, status: "degraded", latency_ms: Date.now() - start, error_code: "network_error", error_message: msg };
  }
}

async function googleListModels(cfg: ProviderConfig): Promise<NormalizedModel[]> {
  const base = cfg.base_url ?? "https://generativelanguage.googleapis.com";
  const res = await fetch(`${base}/v1/models?key=${cfg.api_key ?? ""}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  const json = await res.json() as { models?: Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[] }> };
  return (json.models ?? []).map((m) => {
    const id = m.name.replace("models/", "");
    return {
      model_id: id,
      display_name: m.displayName ?? id,
      lifecycle_status: "active",
      modalities: ["text"],
      capabilities: { supported_methods: m.supportedGenerationMethods ?? [] },
      context_window: null,
      max_output_tokens: null,
      supports_tools: false,
      supports_json: false,
      supports_vision: id.includes("vision") || id.includes("gemini"),
    };
  });
}

// Local runtime: ping base_url, no credentials, no pricing
async function localRuntimeTestConnection(cfg: ProviderConfig): Promise<ConnectionResult> {
  if (!cfg.base_url) {
    return { success: false, status: "degraded", latency_ms: null, error_code: "missing_base_url", error_message: "base_url jest wymagany dla local_runtime" };
  }
  const start = Date.now();
  try {
    // Try /v1/models first, fall back to /health
    const res = await fetch(`${cfg.base_url}/v1/models`, { signal: AbortSignal.timeout(5_000) });
    const latency_ms = Date.now() - start;
    if (res.ok || res.status === 405) {
      return { success: true, status: "connected", latency_ms };
    }
    const res2 = await fetch(`${cfg.base_url}/health`, { signal: AbortSignal.timeout(5_000) });
    return { success: res2.ok, status: res2.ok ? "connected" : "degraded", latency_ms: Date.now() - start };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, status: "degraded", latency_ms: Date.now() - start, error_code: "network_error", error_message: msg };
  }
}

async function localRuntimeListModels(cfg: ProviderConfig): Promise<NormalizedModel[]> {
  if (!cfg.base_url) return [];
  try {
    const res = await fetch(`${cfg.base_url}/v1/models`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return [];
    const json = await res.json() as { data?: Array<{ id: string }> };
    return (json.data ?? []).map((m) => ({
      model_id: m.id,
      display_name: m.id,
      lifecycle_status: "active",
      modalities: ["text"],
      capabilities: {},
      context_window: null,
      max_output_tokens: null,
      supports_tools: false,
      supports_json: false,
      supports_vision: false,
    }));
  } catch {
    return [];
  }
}

// Azure OpenAI: /openai/deployments endpoint, api-key header
async function azureTestConnection(cfg: ProviderConfig): Promise<ConnectionResult> {
  if (!cfg.base_url) {
    return { success: false, status: "degraded", latency_ms: null, error_code: "missing_base_url", error_message: "base_url jest wymagany dla Azure OpenAI" };
  }
  const base = cfg.base_url.replace(/\/$/, "");
  const start = Date.now();
  try {
    const res = await fetch(`${base}/openai/deployments?api-version=2024-02-01`, {
      headers: { "api-key": cfg.api_key ?? "" },
      signal: AbortSignal.timeout(10_000),
    });
    const latency_ms = Date.now() - start;
    if (res.status === 401 || res.status === 403) {
      return { success: false, status: "auth_failed", latency_ms, error_code: `http_${res.status}`, error_message: "Azure API key invalid" };
    }
    if (!res.ok) {
      return { success: false, status: "degraded", latency_ms, error_code: `http_${res.status}`, error_message: res.statusText };
    }
    return { success: true, status: "connected", latency_ms };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, status: "degraded", latency_ms: Date.now() - start, error_code: "network_error", error_message: msg };
  }
}

async function azureListModels(cfg: ProviderConfig): Promise<NormalizedModel[]> {
  if (!cfg.base_url) return [];
  const base = cfg.base_url.replace(/\/$/, "");
  const res = await fetch(`${base}/openai/deployments?api-version=2024-02-01`, {
    headers: { "api-key": cfg.api_key ?? "" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  const json = await res.json() as { value?: Array<{ id?: string; model?: string; provisioningState?: string }> };
  return (json.value ?? []).map((d) => ({
    model_id: d.id ?? d.model ?? "unknown",
    display_name: d.id ?? d.model ?? "unknown",
    lifecycle_status: d.provisioningState === "Succeeded" ? "active" : "unavailable",
    modalities: ["text"],
    capabilities: {},
    context_window: null,
    max_output_tokens: null,
    supports_tools: true,
    supports_json: true,
    supports_vision: (d.model ?? "").includes("gpt-4"),
  }));
}

// Custom: manual-only, no sync
function customTestConnection(): ConnectionResult {
  return { success: true, status: "manual", latency_ms: null, provider_account_info: null };
}

function getAdapter(providerType: string) {
  switch (providerType) {
    case "openai_native":
    case "openai_compatible":
      return { testConnection: openaiTestConnection, listModels: openaiListModels };
    case "azure_openai":
      return { testConnection: azureTestConnection, listModels: azureListModels };
    case "anthropic_native":
      return { testConnection: anthropicTestConnection, listModels: anthropicListModels };
    case "google_native":
      return { testConnection: googleTestConnection, listModels: googleListModels };
    case "local_runtime":
      return { testConnection: localRuntimeTestConnection, listModels: localRuntimeListModels };
    default:
      return {
        testConnection: () => Promise.resolve(customTestConnection()),
        listModels: () => Promise.resolve([] as NormalizedModel[]),
      };
  }
}

// ─── FX rates (NBP) ──────────────────────────────────────────────────────────

interface NbpRate { currency: string; code: string; mid: number }
interface NbpTable { table: string; no: string; effectiveDate: string; rates: NbpRate[] }

async function fetchNbpRates(): Promise<{ rates: NbpRate[]; date: string } | null> {
  try {
    const res = await fetch("https://api.nbp.pl/api/exchangerates/tables/A/?format=json", {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const json = await res.json() as NbpTable[];
    const table = json[0];
    if (!table) return null;
    return { rates: table.rates, date: table.effectiveDate };
  } catch {
    return null;
  }
}

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const PROVIDER_TYPES = [
  "openai_native", "openai_compatible", "anthropic_native",
  "google_native", "azure_openai", "local_runtime", "custom",
] as const;

const createProviderSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional().default(""),
  provider_type: z.enum(PROVIDER_TYPES),
  base_url: z.string().url().nullable().optional(),
  api_key: z.string().optional(),
  organization_id: z.string().max(200).nullable().optional(),
  project_id: z.string().max(200).nullable().optional(),
  workspace_id: z.string().max(200).nullable().optional(),
  region: z.string().max(100).nullable().optional(),
  azure_deployment_name: z.string().max(200).nullable().optional(),
  config: z.record(z.unknown()).optional().default({}),
  default_currency: z.string().length(3).optional().default("USD"),
  is_enabled: z.boolean().optional().default(false),
});

const updateProviderSchema = z.object({
  provider_id: z.string().uuid(),
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(500).optional(),
  base_url: z.string().url().nullable().optional(),
  organization_id: z.string().max(200).nullable().optional(),
  project_id: z.string().max(200).nullable().optional(),
  workspace_id: z.string().max(200).nullable().optional(),
  region: z.string().max(100).nullable().optional(),
  azure_deployment_name: z.string().max(200).nullable().optional(),
  config: z.record(z.unknown()).optional(),
  default_currency: z.string().length(3).optional(),
  is_enabled: z.boolean().optional(),
});

const actionSchemas = {
  list_providers: z.object({
    search: z.string().optional(),
    provider_type: z.string().optional(),
    status: z.string().optional(),
    page: z.number().int().min(1).optional().default(1),
    page_size: z.number().int().min(1).max(100).optional().default(20),
  }),
  get_provider: z.object({ provider_id: z.string().uuid() }),
  create_provider: createProviderSchema,
  update_provider: updateProviderSchema,
  rotate_secret: z.object({ provider_id: z.string().uuid(), api_key: z.string().min(1) }),
  delete_provider: z.object({ provider_id: z.string().uuid() }),
  test_connection: z.object({ provider_id: z.string().uuid() }),
  sync_models: z.object({ provider_id: z.string().uuid() }),
  sync_pricing: z.object({ provider_id: z.string().uuid() }),
  sync_fx_rates: z.object({ currencies: z.array(z.string().length(3)).optional() }),
} as const;

const requestSchema = z.object({
  action: z.enum(Object.keys(actionSchemas) as [keyof typeof actionSchemas, ...Array<keyof typeof actionSchemas>]),
}).passthrough();

// ─── Action handlers ─────────────────────────────────────────────────────────

async function handleListProviders(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.list_providers>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.read");
  const { page, page_size, search, provider_type, status } = input;
  let query = serviceClient.from("ai_providers_safe").select("*", { count: "exact" });
  if (search) query = query.ilike("name", `%${search}%`);
  if (provider_type) query = query.eq("provider_type", provider_type);
  if (status) query = query.eq("status", status);
  const from = (page - 1) * page_size;
  query = query.range(from, from + page_size - 1).order("created_at", { ascending: false });
  const { data, error, count } = await query;
  if (error) return jsonResponse({ error: error.message }, 500);
  return jsonResponse({ data, total: count ?? 0, page, page_size });
}

async function handleGetProvider(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.get_provider>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.read");
  const { provider_id } = input;
  const [providerRes, modelsRes, syncJobsRes] = await Promise.all([
    serviceClient.from("ai_providers_safe").select("*").eq("id", provider_id).maybeSingle(),
    serviceClient.from("ai_provider_models").select("*").eq("provider_id", provider_id).order("model_id"),
    serviceClient.from("ai_provider_sync_jobs").select("*").eq("provider_id", provider_id).order("created_at", { ascending: false }).limit(10),
  ]);
  if (!providerRes.data) return jsonResponse({ error: "Provider nie znaleziony" }, 404);
  return jsonResponse({
    provider: providerRes.data,
    models: modelsRes.data ?? [],
    sync_jobs: syncJobsRes.data ?? [],
  });
}

async function handleCreateProvider(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.create_provider>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.manage");
  const { api_key, ...providerData } = input;
  const { data, error } = await serviceClient
    .from("ai_providers")
    .insert({ ...providerData, created_by: userId })
    .select("id")
    .single();
  if (error) return jsonResponse({ error: error.message }, 500);
  const providerId: string = data.id;
  if (api_key) {
    const { error: vaultError } = await serviceClient.rpc("upsert_ai_provider_secret" as never, {
      p_provider_id: providerId,
      p_secret: api_key,
    } as never);
    if (vaultError) {
      await serviceClient.from("ai_providers").delete().eq("id", providerId);
      return jsonResponse({ error: "Nie udało się zapisać API key w Vault: " + vaultError.message }, 500);
    }
  }
  await writeAudit(serviceClient, userId, "ai_provider.created", providerId, {
    name: providerData.name,
    provider_type: providerData.provider_type,
    has_api_key: !!api_key,
  });
  return jsonResponse({ id: providerId, success: true });
}

async function handleUpdateProvider(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.update_provider>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.manage");
  const { provider_id, ...updates } = input;
  const { error } = await serviceClient.from("ai_providers").update(updates).eq("id", provider_id);
  if (error) return jsonResponse({ error: error.message }, 500);

  const isToggle = "is_enabled" in updates && Object.keys(updates).length === 1;
  const action = isToggle
    ? (updates.is_enabled ? "ai_provider.enabled" : "ai_provider.disabled")
    : "ai_provider.updated";
  await writeAudit(serviceClient, userId, action, provider_id, redactSecrets(updates as Record<string, unknown>));
  return jsonResponse({ success: true });
}

async function handleRotateSecret(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.rotate_secret>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.manage");
  const { provider_id, api_key } = input;
  const { error } = await serviceClient.rpc("upsert_ai_provider_secret" as never, {
    p_provider_id: provider_id,
    p_secret: api_key,
  } as never);
  if (error) return jsonResponse({ error: error.message }, 500);
  await writeAudit(serviceClient, userId, "ai_provider.secret_rotated", provider_id, {});
  return jsonResponse({ success: true });
}

async function handleDeleteProvider(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.delete_provider>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.delete");
  const { provider_id } = input;
  const { data: provider } = await serviceClient
    .from("ai_providers")
    .select("name, provider_type")
    .eq("id", provider_id)
    .maybeSingle();

  await serviceClient.rpc("delete_ai_provider_secret" as never, { p_provider_id: provider_id } as never);
  const { error } = await serviceClient.from("ai_providers").delete().eq("id", provider_id);
  if (error) return jsonResponse({ error: error.message }, 500);
  await writeAudit(serviceClient, userId, "ai_provider.deleted", provider_id, {
    name: provider?.name ?? "",
    provider_type: provider?.provider_type ?? "",
  });
  return jsonResponse({ success: true });
}

async function handleTestConnection(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.test_connection>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.test");
  const { provider_id } = input;
  const { data: provider, error: fetchError } = await serviceClient
    .from("ai_providers")
    .select("provider_type, base_url, region")
    .eq("id", provider_id)
    .maybeSingle();
  if (fetchError || !provider) return jsonResponse({ error: "Provider nie znaleziony" }, 404);

  const { data: apiKeyResult } = await serviceClient.rpc("get_ai_provider_api_key_for_runtime" as never, {
    p_provider_id: provider_id,
  } as never);
  const cfg: ProviderConfig = {
    provider_type: provider.provider_type,
    base_url: provider.base_url,
    api_key: (apiKeyResult as string | null) ?? null,
    region: provider.region,
  };

  const adapter = getAdapter(provider.provider_type);
  const result = await adapter.testConnection(cfg);

  const newStatus = result.success ? "connected" : "degraded";
  await serviceClient.from("ai_providers").update({
    last_connection_status: newStatus,
    last_connection_checked_at: new Date().toISOString(),
    last_connection_error: result.error_message ?? null,
    ...(result.success ? { last_success_at: new Date().toISOString() } : { last_failure_at: new Date().toISOString() }),
    status: newStatus,
  }).eq("id", provider_id);

  await writeAudit(serviceClient, userId, "ai_provider.connection_tested", provider_id, {
    success: result.success,
    status: result.status,
    latency_ms: result.latency_ms,
    error_code: result.error_code ?? null,
  });

  return jsonResponse(result);
}

async function handleSyncModels(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.sync_models>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.sync");
  const { provider_id } = input;
  const { data: provider, error: fetchError } = await serviceClient
    .from("ai_providers")
    .select("provider_type, base_url, region, name")
    .eq("id", provider_id)
    .maybeSingle();
  if (fetchError || !provider) return jsonResponse({ error: "Provider nie znaleziony" }, 404);

  const jobId = await startSyncJob(serviceClient, provider_id, "sync_models", userId);
  const { data: apiKeyResult } = await serviceClient.rpc("get_ai_provider_api_key_for_runtime" as never, {
    p_provider_id: provider_id,
  } as never);

  const cfg: ProviderConfig = {
    provider_type: provider.provider_type,
    base_url: provider.base_url,
    api_key: (apiKeyResult as string | null) ?? null,
    region: provider.region,
  };

  let models: NormalizedModel[] = [];
  const errors: string[] = [];
  try {
    const adapter = getAdapter(provider.provider_type);
    models = await adapter.listModels(cfg);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    errors.push(msg);
    await finishSyncJob(serviceClient, jobId, "failed", {}, "adapter_error", msg);
    await serviceClient.from("ai_providers").update({ status: "sync_failed" }).eq("id", provider_id);
    return jsonResponse({ success: false, error_code: "adapter_error", error_message: msg });
  }

  const now = new Date().toISOString();

  // Count pre-existing models to distinguish added vs updated
  const { count: existingCount } = await serviceClient
    .from("ai_provider_models")
    .select("*", { count: "exact", head: true })
    .eq("provider_id", provider_id)
    .in("model_id", models.map((m) => m.model_id));

  // Batch upsert — replaces N+1 loop
  const { error: upsertError } = await serviceClient
    .from("ai_provider_models")
    .upsert(
      models.map((m) => ({ provider_id, ...m, last_seen_at: now })),
      { onConflict: "provider_id,model_id" },
    );
  if (upsertError) throw new Error(upsertError.message);

  // Mark models absent from this sync as unavailable
  if (models.length > 0) {
    await serviceClient
      .from("ai_provider_models")
      .update({ lifecycle_status: "unavailable" })
      .eq("provider_id", provider_id)
      .lt("last_seen_at", now);
  }

  const updated = existingCount ?? 0;
  const added = models.length - updated;

  await serviceClient.from("ai_providers").update({
    last_models_sync_at: now,
    status: "connected",
  }).eq("id", provider_id);

  const result = { models_added: added, models_updated: updated, total: models.length, errors };
  await finishSyncJob(serviceClient, jobId, "success", result);
  await writeAudit(serviceClient, userId, "ai_provider.models_synced", provider_id, result);
  return jsonResponse({ success: true, ...result });
}

async function handleSyncPricing(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.sync_pricing>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.sync");
  const { provider_id } = input;
  const { data: provider, error: fetchError } = await serviceClient
    .from("ai_providers")
    .select("provider_type, name")
    .eq("id", provider_id)
    .maybeSingle();
  if (fetchError || !provider) return jsonResponse({ error: "Provider nie znaleziony" }, 404);

  // Pricing auto-sync is not available for most providers — mark as manual
  const result = {
    success: true,
    pricing_added: 0,
    pricing_updated: 0,
    currency: "USD",
    fx_rate_date: null as string | null,
    errors: [] as string[],
    note: "Cennik dla tego providera wymaga ręcznego wpisu. Auto-sync niedostępny.",
    source: "manual",
  };

  const now = new Date().toISOString();
  await serviceClient.from("ai_providers").update({ last_pricing_sync_at: now }).eq("id", provider_id);
  await writeAudit(serviceClient, userId, "ai_provider.pricing_synced", provider_id, result);
  return jsonResponse(result);
}

async function handleSyncFxRates(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  _input: z.infer<typeof actionSchemas.sync_fx_rates>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.sync");
  const jobId = await startSyncJob(serviceClient, null, "sync_fx_rates", userId);

  const nbpData = await fetchNbpRates();
  if (!nbpData) {
    await finishSyncJob(serviceClient, jobId, "failed", {}, "nbp_unavailable", "NBP API niedostępne");
    await writeAudit(serviceClient, userId, "fx_rates.synced", null, { success: false, error_code: "nbp_unavailable" });
    return jsonResponse({ success: false, error_code: "nbp_unavailable", rates_updated: 0 });
  }

  let upserted = 0;
  for (const rate of nbpData.rates) {
    const { error } = await serviceClient.from("fx_rates").upsert({
      base_currency: rate.code,
      quote_currency: "PLN",
      rate: rate.mid,
      rate_date: nbpData.date,
      source: "NBP",
      raw_payload: rate,
    }, { onConflict: "base_currency,quote_currency,rate_date,source" });
    if (!error) upserted++;
  }

  const result = { success: true, rates_updated: upserted, source: "NBP", rate_date: nbpData.date };
  await finishSyncJob(serviceClient, jobId, "success", result);
  await writeAudit(serviceClient, userId, "fx_rates.synced", null, result);
  return jsonResponse(result);
}

// ─── Main handler ────────────────────────────────────────────────────────────

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return corsPreflight();

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "Unauthorized" }, 401);

    const callerClient = createCallerClient(authHeader);
    const serviceClient = createServiceClient();

    const { id: userId } = await requireAuthenticatedUser(callerClient);

    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ error: "Nieprawidłowe dane wejściowe", details: parsed.error.issues }, 400);
    }

    const { action } = parsed.data;
    const schema = actionSchemas[action];
    const inputParsed = schema.safeParse(body);
    if (!inputParsed.success) {
      return jsonResponse({ error: "Walidacja nieudana", details: inputParsed.error.issues }, 400);
    }
    const input = inputParsed.data;

    switch (action) {
      case "list_providers":   return handleListProviders(serviceClient, userId, input as z.infer<typeof actionSchemas.list_providers>);
      case "get_provider":     return handleGetProvider(serviceClient, userId, input as z.infer<typeof actionSchemas.get_provider>);
      case "create_provider":  return handleCreateProvider(serviceClient, userId, input as z.infer<typeof actionSchemas.create_provider>);
      case "update_provider":  return handleUpdateProvider(serviceClient, userId, input as z.infer<typeof actionSchemas.update_provider>);
      case "rotate_secret":    return handleRotateSecret(serviceClient, userId, input as z.infer<typeof actionSchemas.rotate_secret>);
      case "delete_provider":  return handleDeleteProvider(serviceClient, userId, input as z.infer<typeof actionSchemas.delete_provider>);
      case "test_connection":  return handleTestConnection(serviceClient, userId, input as z.infer<typeof actionSchemas.test_connection>);
      case "sync_models":      return handleSyncModels(serviceClient, userId, input as z.infer<typeof actionSchemas.sync_models>);
      case "sync_pricing":     return handleSyncPricing(serviceClient, userId, input as z.infer<typeof actionSchemas.sync_pricing>);
      case "sync_fx_rates":    return handleSyncFxRates(serviceClient, userId, input as z.infer<typeof actionSchemas.sync_fx_rates>);
      default:
        return jsonResponse({ error: "Nieznana akcja" }, 400);
    }
  } catch (err) {
    if (err instanceof AuthError) return jsonResponse({ error: err.message }, err.status);
    const msg = err instanceof Error ? err.message : "Wewnętrzny błąd serwera";
    return jsonResponse({ error: msg }, 500);
  }
});
