import {chatBase} from "../_shared/chat.ts";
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

const REDACTED_KEYS = new Set(["api_key", "secret", "password", "token", "key", "authorization"]);

function redactSecrets(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => {
      if (REDACTED_KEYS.has(k.toLowerCase())) return [k, "[REDACTED]"];
      if (v !== null && typeof v === "object" && !Array.isArray(v)) {
        return [k, redactSecrets(v as Record<string, unknown>)];
      }
      if (Array.isArray(v)) {
        return [k, v.map((item) =>
          item !== null && typeof item === "object" ? redactSecrets(item as Record<string, unknown>) : item,
        )];
      }
      return [k, v];
    }),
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
    await serviceClient.rpc("log_audit_event_as" as never, {
      _actor_id: userId,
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

type ProviderRow = Record<string, unknown> & { id: string; config?: Record<string, unknown> | null };

function numberFromConfig(config: Record<string, unknown>, key: string): number {
  const value = config[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

async function enrichProviderRows(
  serviceClient: ReturnType<typeof createServiceClient>,
  providers: ProviderRow[],
): Promise<ProviderRow[]> {
  const ids = providers.map((provider) => provider.id);
  if (ids.length === 0) return providers;

  const [budgetsRes, usageRes] = await Promise.all([
    serviceClient
      .from("ai_provider_budgets")
      .select("provider_id, budget_amount, budget_amount_pln, warning_threshold_percent, hard_limit_enabled")
      .eq("period", "monthly")
      .in("provider_id", ids),
    serviceClient
      .from("ai_monthly_provider_cost")
      .select("provider_id, cost_pln")
      .in("provider_id", ids),
  ]);

  if (budgetsRes.error) throw new Error(budgetsRes.error.message);
  if (usageRes.error) throw new Error(usageRes.error.message);

  const budgetByProvider = new Map<string, Record<string, unknown>>();
  for (const row of budgetsRes.data ?? []) {
    budgetByProvider.set(String(row.provider_id), row as Record<string, unknown>);
  }
  const usageByProvider = new Map<string, Record<string, unknown>>();
  for (const row of usageRes.data ?? []) {
    usageByProvider.set(String(row.provider_id), row as Record<string, unknown>);
  }

  return providers.map((provider) => {
    const config = (provider.config ?? {}) as Record<string, unknown>;
    const budget = budgetByProvider.get(provider.id);
    const usage = usageByProvider.get(provider.id);
    const warning = Number(budget?.warning_threshold_percent ?? config.budget_warning_threshold ?? 85);
    const hardLimit = Boolean(budget?.hard_limit_enabled ?? config.budget_overflow_mode === "block");
    return {
      ...provider,
      budget_monthly: Number(budget?.budget_amount ?? numberFromConfig(config, "budget_monthly")),
      budget_monthly_pln: Number(budget?.budget_amount_pln ?? numberFromConfig(config, "budget_monthly_pln")),
      budget_used: 0,
      budget_used_pln: Number(usage?.cost_pln ?? 0),
      budget_warning_threshold: warning === 70 || warning === 85 || warning === 95 ? warning : 85,
      budget_overflow_mode: hardLimit ? "block" : "warn",
      budget_hard_limit_enabled: hardLimit,
    };
  });
}

async function upsertProviderBudget(
  serviceClient: ReturnType<typeof createServiceClient>,
  providerId: string,
  config: Record<string, unknown> | undefined,
  defaultCurrency: string | undefined,
): Promise<void> {
  const cfg = config ?? {};
  const budgetAmount = numberFromConfig(cfg, "budget_monthly");
  const budgetAmountPln = numberFromConfig(cfg, "budget_monthly_pln");
  const warningThreshold = Number(cfg.budget_warning_threshold ?? 85);
  const overflowMode = cfg.budget_overflow_mode === "block" ? "block" : "warn";
  const { error } = await serviceClient.from("ai_provider_budgets").upsert({
    provider_id: providerId,
    period: "monthly",
    currency: defaultCurrency ?? "USD",
    budget_amount: budgetAmount > 0 ? budgetAmount : null,
    budget_amount_pln: budgetAmountPln > 0 ? budgetAmountPln : null,
    warning_threshold_percent: warningThreshold,
    hard_limit_enabled: overflowMode === "block",
  }, { onConflict: "provider_id,period" });
  if (error) throw new Error(error.message);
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
  categories?: string[];
}

// Heuristic mapping of a discovered model to functional sections, used to filter
// the model picker per section. Mutually-exclusive primary kind, with "vision"
// added on top of chat for multimodal models. Unknown/utility models (moderation,
// guard) get no category and won't appear in any section's picker.
function categorizeModel(m: NormalizedModel): string[] {
  const id = m.model_id.toLowerCase();
  const mods = Array.isArray(m.modalities) ? m.modalities : [];
  const hit = (...subs: string[]) => subs.some((s) => id.includes(s));
  const cats: string[] = [];

  if (mods.includes("embeddings") || hit("embedding", "embed")) {
    cats.push("embedding");
  } else if (hit("rerank")) {
    cats.push("rerank");
  } else if (hit("dall-e", "dalle", "gpt-image", "image-1", "imagen", "stable-diffusion", "sdxl", "flux", "image-gen")) {
    cats.push("image");
  } else if (hit("whisper", "transcribe", "speech-to-text", "asr")) {
    cats.push("voice_stt");
  } else if (hit("tts", "text-to-speech", "audio-speech")) {
    cats.push("voice_tts");
  } else if (hit("moderation", "guard")) {
    // safety/utility models — no user-facing section
  } else {
    cats.push("chat");
    if (m.supports_vision || mods.includes("image")) cats.push("vision");
  }
  if (hit("search") && !cats.includes("search")) cats.push("search");
  return cats;
}

// OpenAI-compatible: /v1/models endpoint
async function openaiTestConnection(cfg: ProviderConfig): Promise<ConnectionResult> {
  const base = chatBase(cfg);
  const start = Date.now();
  try {
    const res = await fetch(`${base}/v1/models`, { redirect:"error",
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
  const base = chatBase(cfg);
  const res = await fetch(`${base}/v1/models`, { redirect:"error",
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
  const base = chatBase(cfg);
  const start = Date.now();
  try {
    const res = await fetch(`${base}/v1/models`, { redirect:"error",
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
  const base = chatBase(cfg);
  const res = await fetch(`${base}/v1/models`, { redirect:"error",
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
  const base = chatBase(cfg);
  const start = Date.now();
  try {
    const res = await fetch(`${base}/v1beta/models?pageSize=1000`, { redirect:"error",
      headers: {"x-goog-api-key":cfg.api_key??""},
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
  const base = chatBase(cfg);
  const res = await fetch(`${base}/v1beta/models?pageSize=1000`, { redirect:"error",
      headers: {"x-goog-api-key":cfg.api_key??""},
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
  const base = chatBase(cfg);
  const start = Date.now();
  try {
    // Try /v1/models first, fall back to /health
    const res = await fetch(`${base}/v1/models`, { redirect:"error", signal: AbortSignal.timeout(5_000) });
    const latency_ms = Date.now() - start;
    if (res.ok) {
      return { success: true, status: "connected", latency_ms };
    }
    const res2 = await fetch(`${base}/health`, { redirect:"error", signal: AbortSignal.timeout(5_000) });
    return { success: res2.ok, status: res2.ok ? "connected" : "degraded", latency_ms: Date.now() - start };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, status: "degraded", latency_ms: Date.now() - start, error_code: "network_error", error_message: msg };
  }
}

async function localRuntimeListModels(cfg: ProviderConfig): Promise<NormalizedModel[]> {
  if (!cfg.base_url) return [];
  const base = chatBase(cfg);
  try {
    const res = await fetch(`${base}/v1/models`, { redirect:"error", signal: AbortSignal.timeout(10_000) });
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
  const base = chatBase(cfg);
  const start = Date.now();
  try {
    const res = await fetch(`${base}/openai/v1/models`, { redirect:"error",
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
  const base = chatBase(cfg);
  const res = await fetch(`${base}/openai/v1/models`, { redirect:"error",
    headers: { "api-key": cfg.api_key ?? "" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  const json = await res.json() as {data?:Array<{id:string}>};
  const value=cfg.azure_deployment_name?[{id:cfg.azure_deployment_name}]:json.data??[];
  return value.map((d) => ({
    model_id: d.id,
    display_name: d.id,
    lifecycle_status: "active",
    modalities: ["text"],
    capabilities: {},
    context_window: null,
    max_output_tokens: null,
    supports_tools: true,
    supports_json: true,
    supports_vision: d.id.includes("gpt-4"),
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

// ─── Hardcoded pricing catalog ───────────────────────────────────────────────
// Prices are "per 1M tokens" for token-based unit_types, unless noted otherwise.
// Source: public provider documentation (https://openai.com/api/pricing etc.)
// Catalog version tag stored in raw_pricing for future invalidation.

const PRICING_CATALOG_VERSION = "2025-05-31";

interface CatalogEntry { unit_type: string; price: number; currency: string }
type ModelCatalog = Record<string, CatalogEntry[]>;

const OPENAI_CATALOG: ModelCatalog = {
  "gpt-4o":                    [{ unit_type: "input_token", price: 2.50, currency: "USD" }, { unit_type: "output_token", price: 10.00, currency: "USD" }, { unit_type: "cached_input_token", price: 1.25, currency: "USD" }],
  "gpt-4o-2024-11-20":         [{ unit_type: "input_token", price: 2.50, currency: "USD" }, { unit_type: "output_token", price: 10.00, currency: "USD" }, { unit_type: "cached_input_token", price: 1.25, currency: "USD" }],
  "gpt-4o-2024-08-06":         [{ unit_type: "input_token", price: 2.50, currency: "USD" }, { unit_type: "output_token", price: 10.00, currency: "USD" }, { unit_type: "cached_input_token", price: 1.25, currency: "USD" }],
  "gpt-4o-mini":               [{ unit_type: "input_token", price: 0.15, currency: "USD" }, { unit_type: "output_token", price: 0.60, currency: "USD" }, { unit_type: "cached_input_token", price: 0.075, currency: "USD" }],
  "gpt-4o-mini-2024-07-18":    [{ unit_type: "input_token", price: 0.15, currency: "USD" }, { unit_type: "output_token", price: 0.60, currency: "USD" }, { unit_type: "cached_input_token", price: 0.075, currency: "USD" }],
  "gpt-4-turbo":               [{ unit_type: "input_token", price: 10.00, currency: "USD" }, { unit_type: "output_token", price: 30.00, currency: "USD" }],
  "gpt-4-turbo-preview":       [{ unit_type: "input_token", price: 10.00, currency: "USD" }, { unit_type: "output_token", price: 30.00, currency: "USD" }],
  "gpt-4":                     [{ unit_type: "input_token", price: 30.00, currency: "USD" }, { unit_type: "output_token", price: 60.00, currency: "USD" }],
  "gpt-3.5-turbo":             [{ unit_type: "input_token", price: 0.50, currency: "USD" }, { unit_type: "output_token", price: 1.50, currency: "USD" }],
  "o1":                        [{ unit_type: "input_token", price: 15.00, currency: "USD" }, { unit_type: "output_token", price: 60.00, currency: "USD" }, { unit_type: "cached_input_token", price: 7.50, currency: "USD" }],
  "o1-2024-12-17":             [{ unit_type: "input_token", price: 15.00, currency: "USD" }, { unit_type: "output_token", price: 60.00, currency: "USD" }, { unit_type: "cached_input_token", price: 7.50, currency: "USD" }],
  "o1-mini":                   [{ unit_type: "input_token", price: 3.00, currency: "USD" }, { unit_type: "output_token", price: 12.00, currency: "USD" }, { unit_type: "cached_input_token", price: 1.50, currency: "USD" }],
  "o1-preview":                [{ unit_type: "input_token", price: 15.00, currency: "USD" }, { unit_type: "output_token", price: 60.00, currency: "USD" }],
  "o3":                        [{ unit_type: "input_token", price: 10.00, currency: "USD" }, { unit_type: "output_token", price: 40.00, currency: "USD" }, { unit_type: "cached_input_token", price: 2.50, currency: "USD" }],
  "o3-mini":                   [{ unit_type: "input_token", price: 1.10, currency: "USD" }, { unit_type: "output_token", price: 4.40, currency: "USD" }, { unit_type: "cached_input_token", price: 0.55, currency: "USD" }],
  "o4-mini":                   [{ unit_type: "input_token", price: 1.10, currency: "USD" }, { unit_type: "output_token", price: 4.40, currency: "USD" }, { unit_type: "cached_input_token", price: 0.275, currency: "USD" }],
  "text-embedding-3-small":    [{ unit_type: "input_token", price: 0.02, currency: "USD" }],
  "text-embedding-3-large":    [{ unit_type: "input_token", price: 0.13, currency: "USD" }],
  "text-embedding-ada-002":    [{ unit_type: "input_token", price: 0.10, currency: "USD" }],
};

const ANTHROPIC_CATALOG: ModelCatalog = {
  "claude-opus-4-8":                [{ unit_type: "input_token", price: 15.00, currency: "USD" }, { unit_type: "output_token", price: 75.00, currency: "USD" }, { unit_type: "cached_input_token", price: 1.50, currency: "USD" }],
  "claude-opus-4-8-20251001":       [{ unit_type: "input_token", price: 15.00, currency: "USD" }, { unit_type: "output_token", price: 75.00, currency: "USD" }, { unit_type: "cached_input_token", price: 1.50, currency: "USD" }],
  "claude-sonnet-4-6":              [{ unit_type: "input_token", price: 3.00, currency: "USD" }, { unit_type: "output_token", price: 15.00, currency: "USD" }, { unit_type: "cached_input_token", price: 0.30, currency: "USD" }],
  "claude-sonnet-4-6-20251001":     [{ unit_type: "input_token", price: 3.00, currency: "USD" }, { unit_type: "output_token", price: 15.00, currency: "USD" }, { unit_type: "cached_input_token", price: 0.30, currency: "USD" }],
  "claude-haiku-4-5":               [{ unit_type: "input_token", price: 0.80, currency: "USD" }, { unit_type: "output_token", price: 4.00, currency: "USD" }, { unit_type: "cached_input_token", price: 0.08, currency: "USD" }],
  "claude-haiku-4-5-20251001":      [{ unit_type: "input_token", price: 0.80, currency: "USD" }, { unit_type: "output_token", price: 4.00, currency: "USD" }, { unit_type: "cached_input_token", price: 0.08, currency: "USD" }],
  "claude-3-5-sonnet-20241022":     [{ unit_type: "input_token", price: 3.00, currency: "USD" }, { unit_type: "output_token", price: 15.00, currency: "USD" }, { unit_type: "cached_input_token", price: 0.30, currency: "USD" }],
  "claude-3-5-haiku-20241022":      [{ unit_type: "input_token", price: 0.80, currency: "USD" }, { unit_type: "output_token", price: 4.00, currency: "USD" }, { unit_type: "cached_input_token", price: 0.08, currency: "USD" }],
  "claude-3-opus-20240229":         [{ unit_type: "input_token", price: 15.00, currency: "USD" }, { unit_type: "output_token", price: 75.00, currency: "USD" }, { unit_type: "cached_input_token", price: 1.50, currency: "USD" }],
  "claude-3-sonnet-20240229":       [{ unit_type: "input_token", price: 3.00, currency: "USD" }, { unit_type: "output_token", price: 15.00, currency: "USD" }],
  "claude-3-haiku-20240307":        [{ unit_type: "input_token", price: 0.25, currency: "USD" }, { unit_type: "output_token", price: 1.25, currency: "USD" }, { unit_type: "cached_input_token", price: 0.03, currency: "USD" }],
};

const GOOGLE_CATALOG: ModelCatalog = {
  "gemini-2.5-pro":            [{ unit_type: "input_token", price: 1.25, currency: "USD" }, { unit_type: "output_token", price: 10.00, currency: "USD" }, { unit_type: "cached_input_token", price: 0.3125, currency: "USD" }],
  "gemini-2.5-flash":          [{ unit_type: "input_token", price: 0.15, currency: "USD" }, { unit_type: "output_token", price: 0.60, currency: "USD" }, { unit_type: "cached_input_token", price: 0.0375, currency: "USD" }],
  "gemini-2.0-flash":          [{ unit_type: "input_token", price: 0.10, currency: "USD" }, { unit_type: "output_token", price: 0.40, currency: "USD" }, { unit_type: "cached_input_token", price: 0.025, currency: "USD" }],
  "gemini-2.0-flash-lite":     [{ unit_type: "input_token", price: 0.075, currency: "USD" }, { unit_type: "output_token", price: 0.30, currency: "USD" }],
  "gemini-1.5-pro":            [{ unit_type: "input_token", price: 1.25, currency: "USD" }, { unit_type: "output_token", price: 5.00, currency: "USD" }, { unit_type: "cached_input_token", price: 0.3125, currency: "USD" }],
  "gemini-1.5-flash":          [{ unit_type: "input_token", price: 0.075, currency: "USD" }, { unit_type: "output_token", price: 0.30, currency: "USD" }, { unit_type: "cached_input_token", price: 0.01875, currency: "USD" }],
  "gemini-1.5-flash-8b":       [{ unit_type: "input_token", price: 0.0375, currency: "USD" }, { unit_type: "output_token", price: 0.15, currency: "USD" }],
};

function getCatalogForProvider(providerType: string): ModelCatalog | null {
  switch (providerType) {
    case "openai_native": return OPENAI_CATALOG;
    case "anthropic_native": return ANTHROPIC_CATALOG;
    case "google_native": return GOOGLE_CATALOG;
    default: return null;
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
  billing_mode: z.enum(["metered", "subscription", "credits", "prepaid", "free"]).optional().default("metered"),
  is_enabled: z.boolean().optional().default(false),
});

const BILLING_MODES = ["metered", "subscription", "credits", "prepaid", "free"] as const;
const MODEL_CATEGORIES = [
  "chat", "embedding", "search", "rerank", "voice_tts", "voice_stt", "image", "vision",
] as const;
const MODEL_MODALITIES = ["text", "image", "audio", "video", "embeddings"] as const;
const PRICING_UNIT_TYPES = [
  "input_token", "cached_input_token", "output_token",
  "batch_input_token", "batch_output_token",
  "request", "image", "audio_minute", "video_second",
  "search_query", "tool_call", "credit", "other",
] as const;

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
  billing_mode: z.enum(BILLING_MODES).optional(),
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
  update_provider_model: z.object({
    provider_id: z.string().uuid(),
    model_id: z.string().min(1).max(200),
    display_name: z.string().trim().max(200).optional(),
    lifecycle_status: z.enum(["active", "legacy", "deprecated", "unavailable", "unknown"]).optional(),
    modalities: z.array(z.enum(MODEL_MODALITIES)).optional(),
    input_modalities: z.array(z.enum(MODEL_MODALITIES)).optional(),
    output_modalities: z.array(z.enum(MODEL_MODALITIES)).optional(),
    context_window: z.number().int().positive().nullable().optional(),
    max_output_tokens: z.number().int().positive().nullable().optional(),
    speed_tier: z.string().trim().max(80).nullable().optional(),
    knowledge_cutoff: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    reasoning_supported: z.boolean().optional(),
    reasoning_token_support: z.boolean().optional(),
    cache_supported: z.boolean().optional(),
    supports_tools: z.boolean().optional(),
    supports_json: z.boolean().optional(),
    supports_vision: z.boolean().optional(),
    is_default: z.boolean().optional(),
    capabilities: z.record(z.unknown()).optional(),
  }),
  upsert_model_pricing: z.object({
    provider_id: z.string().uuid(),
    model_id: z.string().min(1).max(200),
    pricing: z.array(z.object({
      unit_type: z.enum(PRICING_UNIT_TYPES),
      price: z.number().min(0),
      currency: z.string().trim().length(3).default("USD"),
    })).max(PRICING_UNIT_TYPES.length),
  }),

  // ── AI Models registry & usage ──
  list_registered_models: z.object({ category: z.enum(MODEL_CATEGORIES).optional() }),
  upsert_registered_model: z.object({
    id: z.string().uuid().optional(),
    category: z.enum(MODEL_CATEGORIES),
    provider_id: z.string().uuid(),
    source_model_id: z.string().min(1).max(200),
    display_name: z.string().max(200).optional().default(""),
    params: z.record(z.unknown()).optional().default({}),
    notes: z.string().max(1000).nullable().optional(),
    is_enabled: z.boolean().optional().default(true),
  }),
  delete_registered_model: z.object({ id: z.string().uuid() }),
  reorder_registered_models: z.object({
    category: z.enum(MODEL_CATEGORIES),
    ordered_ids: z.array(z.string().uuid()).min(1),
  }),
  record_usage: z.object({
    provider_id: z.string().uuid(),
    model_id: z.string().min(1).max(200),
    category: z.enum(MODEL_CATEGORIES).optional(),
    input_tokens: z.number().int().min(0).optional().default(0),
    output_tokens: z.number().int().min(0).optional().default(0),
    cached_input_tokens: z.number().int().min(0).optional().default(0),
    requests: z.number().int().min(0).optional().default(1),
    credits_used: z.number().min(0).optional().default(0),
    cost_native: z.number().min(0).nullable().optional(),
    currency: z.string().length(3).optional(),
    source: z.enum(["ingestion", "manual"]).optional().default("ingestion"),
    external_ref: z.string().max(200).nullable().optional(),
    occurred_at: z.string().datetime().optional(),
  }),
  get_usage_summary: z.object({
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  }),
  sync_usage: z.object({ provider_id: z.string().uuid() }),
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
  const enriched = await enrichProviderRows(serviceClient, (data ?? []) as ProviderRow[]);
  return jsonResponse({ data: enriched, total: count ?? 0, page, page_size });
}

async function handleGetProvider(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.get_provider>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.read");
  const { provider_id } = input;
  const [providerRes, modelsRes, syncJobsRes, pricingRes] = await Promise.all([
    serviceClient.from("ai_providers_safe").select("*").eq("id", provider_id).maybeSingle(),
    serviceClient.from("ai_provider_models").select("*").eq("provider_id", provider_id).order("model_id"),
    serviceClient.from("ai_provider_sync_jobs").select("*").eq("provider_id", provider_id).order("created_at", { ascending: false }).limit(10),
    serviceClient.from("ai_model_pricing").select("*").eq("provider_id", provider_id).order("model_id").order("unit_type"),
  ]);
  if (!providerRes.data) return jsonResponse({ error: "Provider nie znaleziony" }, 404);
  const [provider] = await enrichProviderRows(serviceClient, [providerRes.data as ProviderRow]);
  return jsonResponse({
    provider,
    models: modelsRes.data ?? [],
    sync_jobs: syncJobsRes.data ?? [],
    pricing: pricingRes.data ?? [],
  });
}

async function handleCreateProvider(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.create_provider>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.manage");
  const { api_key, ...providerData } = input;
  try {chatBase(providerData)}catch{return jsonResponse({error:"Podaj prawidłowy adres HTTPS dostawcy."},400)}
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
  await upsertProviderBudget(serviceClient, providerId, providerData.config as Record<string, unknown> | undefined, providerData.default_currency);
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
  if(updates.base_url)try{chatBase({provider_type:"custom",base_url:updates.base_url})}catch{return jsonResponse({error:"Nieprawidłowy adres dostawcy."},400)}
  const { error } = await serviceClient.from("ai_providers").update(updates).eq("id", provider_id);
  if (error) return jsonResponse({ error: error.message }, 500);
  if ("config" in updates || "default_currency" in updates) {
    const { data: current } = await serviceClient
      .from("ai_providers")
      .select("config, default_currency")
      .eq("id", provider_id)
      .maybeSingle();
    await upsertProviderBudget(
      serviceClient,
      provider_id,
      current?.config as Record<string, unknown> | undefined,
      current?.default_currency as string | undefined,
    );
  }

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
  if (!provider) return jsonResponse({ error: "Provider nie znaleziony" }, 404);

  // Delete DB row first; if it fails, Vault secret stays intact (recoverable state).
  const { error } = await serviceClient.from("ai_providers").delete().eq("id", provider_id);
  if (error) return jsonResponse({ error: error.message }, 500);

  // Best-effort Vault cleanup after the row is gone (orphaned secret is harmless but tidy).
  const { error: vaultError } = await serviceClient.rpc("delete_ai_provider_secret" as never, { p_provider_id: provider_id } as never);
  if (vaultError) {
    // Log but don't fail — the provider row is already deleted.
    console.warn(`[ai-providers] Vault cleanup failed for ${provider_id}: ${vaultError.message}`);
  }

  await writeAudit(serviceClient, userId, "ai_provider.deleted", provider_id, {
    name: provider.name,
    provider_type: provider.provider_type,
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
    .select("provider_type, base_url, azure_deployment_name, region")
    .eq("id", provider_id)
    .maybeSingle();
  if (fetchError || !provider) return jsonResponse({ error: "Provider nie znaleziony" }, 404);

  const { data: apiKeyResult } = await serviceClient.rpc("get_ai_provider_api_key_for_runtime" as never, {
    p_provider_id: provider_id,
  } as never);
  const apiKey = (apiKeyResult as string | null) ?? null;

  // Providers that require a key (everything except local_runtime and custom) should
  // return secret_missing immediately instead of sending an empty Bearer header.
  const keyRequired = !["local_runtime", "custom"].includes(provider.provider_type);
  if (keyRequired && !apiKey) {
    const now = new Date().toISOString();
    await serviceClient.from("ai_providers").update({
      last_connection_status: "secret_missing",
      last_connection_checked_at: now,
      last_connection_error: "Brak klucza API",
      last_failure_at: now,
      status: "secret_missing",
    }).eq("id", provider_id);
    await writeAudit(serviceClient, userId, "ai_provider.connection_tested", provider_id, {
      success: false,
      status: "secret_missing",
      latency_ms: null,
      error_code: "secret_missing",
    });
    return jsonResponse({
      success: false,
      status: "secret_missing",
      latency_ms: null,
      error_code: "secret_missing",
      error_message: "Brak klucza API — dodaj klucz przez rotację sekretu",
    });
  }

  const cfg: ProviderConfig = {
    provider_type: provider.provider_type,
    base_url: provider.base_url,
    azure_deployment_name: provider.azure_deployment_name,
    api_key: apiKey,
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
    .select("provider_type, base_url, azure_deployment_name, region, name")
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
    azure_deployment_name: provider.azure_deployment_name,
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

  // Batch upsert — replaces N+1 loop. Categorize each model so the picker can
  // filter by section.
  if(!models.length){
    await finishSyncJob(serviceClient,jobId,"failed",{},"empty_catalog","Brak modeli w odpowiedzi");
    return jsonResponse({success:false,error:"Brak modeli w odpowiedzi dostawcy."},422);
  }
  const { error: upsertError } = await serviceClient
    .from("ai_provider_models")
    .upsert(
      models.map((m) => ({
        provider_id,
        ...m,
        input_modalities: m.modalities,
        output_modalities: m.modalities,
        categories: categorizeModel(m),
        last_seen_at: now,
      })),
      { onConflict: "provider_id,model_id" },
    );
  if (upsertError) {
    await finishSyncJob(serviceClient, jobId, "failed", {}, "upsert_error", upsertError.message);
    await serviceClient.from("ai_providers").update({ status: "sync_failed" }).eq("id", provider_id);
    return jsonResponse({ success: false, error_code: "upsert_error", error_message: upsertError.message });
  }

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
    .select("provider_type, name, default_currency")
    .eq("id", provider_id)
    .maybeSingle();
  if (fetchError || !provider) return jsonResponse({ error: "Provider nie znaleziony" }, 404);

  const catalog = getCatalogForProvider(provider.provider_type);
  if (!catalog) {
    const jobId = await startSyncJob(serviceClient, provider_id, "sync_pricing", userId);
    const result = { success: false, pricing_added: 0, pricing_updated: 0,
      note: `Cennik nie jest dostępny dla typu ${provider.provider_type}. Wprowadź ceny ręcznie.` };
    await finishSyncJob(serviceClient, jobId, "failed", result, "not_supported",
      `Cennik nie jest dostępny dla typu ${provider.provider_type}`);
    await writeAudit(serviceClient, userId, "ai_provider.pricing_synced", provider_id, result);
    return jsonResponse({ ...result, error_code: "not_supported" }, 422);
  }

  const jobId = await startSyncJob(serviceClient, provider_id, "sync_pricing", userId);

  // Fetch the latest PLN exchange rate for USD (catalog prices are always in USD)
  let fxRate: number | null = null;
  let fxRateDate: string | null = null;
  const { data: fxRow } = await serviceClient
    .from("fx_rates")
    .select("rate, rate_date")
    .eq("base_currency", "USD")
    .eq("quote_currency", "PLN")
    .order("rate_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (fxRow) { fxRate = fxRow.rate; fxRateDate = fxRow.rate_date; }

  // Build upsert rows from catalog
  const now = new Date().toISOString();
  const rows = Object.entries(catalog).flatMap(([modelId, entries]) =>
    entries.map((e) => ({
      provider_id,
      model_id: modelId,
      unit_type: e.unit_type,
      price: e.price,
      currency: e.currency,
      price_pln: fxRate !== null ? parseFloat((e.price * fxRate).toFixed(8)) : null,
      fx_rate: fxRate,
      fx_rate_date: fxRateDate,
      source: "public_parser",
      raw_pricing: { catalog_version: PRICING_CATALOG_VERSION },
      valid_from: now,
    })),
  );

  // Count pre-existing rows to distinguish added vs updated
  const { count: existingCount } = await serviceClient
    .from("ai_model_pricing")
    .select("*", { count: "exact", head: true })
    .eq("provider_id", provider_id)
    .in("model_id", Object.keys(catalog))
    .in("unit_type", [...new Set(rows.map((r) => r.unit_type))]);

  const { error: upsertError } = await serviceClient
    .from("ai_model_pricing")
    .upsert(rows, { onConflict: "provider_id,model_id,unit_type" });

  if (upsertError) {
    await finishSyncJob(serviceClient, jobId, "failed", {}, "upsert_error", upsertError.message);
    await writeAudit(serviceClient, userId, "ai_provider.pricing_synced", provider_id,
      { success: false, error_code: "upsert_error" });
    return jsonResponse({ success: false, error_code: "upsert_error", error_message: upsertError.message }, 500);
  }

  const updated = existingCount ?? 0;
  const added = rows.length - updated;

  await serviceClient.from("ai_providers")
    .update({ last_pricing_sync_at: now })
    .eq("id", provider_id);

  const result = {
    success: true,
    pricing_added: added,
    pricing_updated: updated,
    total: rows.length,
    models_in_catalog: Object.keys(catalog).length,
    source: "public_parser",
    catalog_version: PRICING_CATALOG_VERSION,
    fx_rate: fxRate,
    fx_rate_date: fxRateDate,
  };
  await finishSyncJob(serviceClient, jobId, "success", result);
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

  const { error: upsertError, data: upsertData } = await serviceClient.from("fx_rates").upsert(
    nbpData.rates.map((rate) => ({
      base_currency: rate.code,
      quote_currency: "PLN",
      rate: rate.mid,
      rate_date: nbpData.date,
      source: "NBP",
      raw_payload: rate,
    })),
    { onConflict: "base_currency,quote_currency,rate_date,source" },
  );
  if (upsertError) {
    await finishSyncJob(serviceClient, jobId, "failed", {}, "upsert_error", upsertError.message);
    await writeAudit(serviceClient, userId, "fx_rates.synced", null, { success: false, error_code: "upsert_error" });
    return jsonResponse({ success: false, error_code: "upsert_error", rates_updated: 0 });
  }
  const upserted = Array.isArray(upsertData) ? (upsertData as unknown[]).length : nbpData.rates.length;

  const result = { success: true, rates_updated: upserted, source: "NBP", rate_date: nbpData.date };
  await finishSyncJob(serviceClient, jobId, "success", result);
  await writeAudit(serviceClient, userId, "fx_rates.synced", null, result);
  return jsonResponse(result);
}

// ─── AI Models registry handlers ─────────────────────────────────────────────

async function handleListRegisteredModels(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.list_registered_models>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.read");
  let query = serviceClient
    .from("ai_model_registry")
    .select("*")
    .order("category")
    .order("priority")
    .order("created_at");
  if (input.category) query = query.eq("category", input.category);
  const { data, error } = await query;
  if (error) return jsonResponse({ error: error.message }, 500);
  return jsonResponse({ data: data ?? [] });
}

async function handleUpsertRegisteredModel(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.upsert_registered_model>,
) {
  await requirePermission(serviceClient, userId, "ai.models.manage");
  const { id, ...fields } = input;

  if (id) {
    const { error } = await serviceClient
      .from("ai_model_registry")
      .update({
        display_name: fields.display_name,
        params: fields.params,
        notes: fields.notes ?? null,
        is_enabled: fields.is_enabled,
      })
      .eq("id", id);
    if (error) return jsonResponse({ error: error.message }, 500);
    await writeAudit(serviceClient, userId, "ai_model.updated", id, {
      category: fields.category,
      provider_id: fields.provider_id,
      source_model_id: fields.source_model_id,
    });
    return jsonResponse({ id, success: true });
  }

  // New registration: append to the end of the category (highest priority value).
  const { data: maxRow } = await serviceClient
    .from("ai_model_registry")
    .select("priority")
    .eq("category", fields.category)
    .order("priority", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextPriority = ((maxRow?.priority as number | undefined) ?? 0) + 10;

  const { data, error } = await serviceClient
    .from("ai_model_registry")
    .insert({
      category: fields.category,
      provider_id: fields.provider_id,
      source_model_id: fields.source_model_id,
      display_name: fields.display_name,
      params: fields.params,
      notes: fields.notes ?? null,
      is_enabled: fields.is_enabled,
      priority: nextPriority,
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) return jsonResponse({ error: error.message }, 500);
  await writeAudit(serviceClient, userId, "ai_model.registered", data.id, {
    category: fields.category,
    provider_id: fields.provider_id,
    source_model_id: fields.source_model_id,
  });
  return jsonResponse({ id: data.id, success: true });
}

async function handleDeleteRegisteredModel(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.delete_registered_model>,
) {
  await requirePermission(serviceClient, userId, "ai.models.manage");
  const { error } = await serviceClient.from("ai_model_registry").delete().eq("id", input.id);
  if (error) return jsonResponse({ error: error.message }, 500);
  await writeAudit(serviceClient, userId, "ai_model.unregistered", input.id, {});
  return jsonResponse({ success: true });
}

async function handleReorderRegisteredModels(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.reorder_registered_models>,
) {
  await requirePermission(serviceClient, userId, "ai.models.manage");
  // Assign priorities 10, 20, 30… in the supplied order (scoped to the category).
  for (let i = 0; i < input.ordered_ids.length; i++) {
    const { error } = await serviceClient
      .from("ai_model_registry")
      .update({ priority: (i + 1) * 10 })
      .eq("id", input.ordered_ids[i])
      .eq("category", input.category);
    if (error) return jsonResponse({ error: error.message }, 500);
  }
  await writeAudit(serviceClient, userId, "ai_model.reordered", null, {
    category: input.category,
    count: input.ordered_ids.length,
  });
  return jsonResponse({ success: true });
}

async function handleRecordUsage(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.record_usage>,
) {
  await requirePermission(serviceClient, userId, "ai.usage.write");
  const { data, error } = await serviceClient.rpc("record_ai_model_usage" as never, {
    p_provider_id: input.provider_id,
    p_model_id: input.model_id,
    p_category: input.category ?? null,
    p_input_tokens: input.input_tokens,
    p_output_tokens: input.output_tokens,
    p_cached_input_tokens: input.cached_input_tokens,
    p_requests: input.requests,
    p_credits_used: input.credits_used,
    p_cost_native: input.cost_native ?? null,
    p_currency: input.currency ?? null,
    p_source: input.source,
    p_external_ref: input.external_ref ?? null,
    p_occurred_at: input.occurred_at ?? new Date().toISOString(),
  } as never);
  if (error) return jsonResponse({ error: error.message }, 500);
  return jsonResponse({ id: data as unknown as string, success: true });
}

async function handleGetUsageSummary(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.get_usage_summary>,
) {
  await requirePermission(serviceClient, userId, "ai.usage.read");
  // Date-range filtering aggregates from the raw ledger; the unbounded case uses
  // the precomputed rollup views for speed.
  if (input.from || input.to) {
    let q = serviceClient
      .from("ai_model_usage")
      .select("provider_id, model_id, category, input_tokens, output_tokens, cached_input_tokens, requests, credits_used, cost_pln, cost_native, occurred_at");
    if (input.from) q = q.gte("occurred_at", input.from);
    if (input.to) q = q.lte("occurred_at", input.to);
    const { data, error } = await q;
    if (error) return jsonResponse({ error: error.message }, 500);
    return jsonResponse({ events: data ?? [], by_provider: [], by_model: [], ranged: true });
  }
  const [byProvider, byModel] = await Promise.all([
    serviceClient.from("ai_monthly_provider_cost").select("*"),
    serviceClient.from("ai_model_usage_totals").select("*"),
  ]);
  if (byProvider.error) return jsonResponse({ error: byProvider.error.message }, 500);
  if (byModel.error) return jsonResponse({ error: byModel.error.message }, 500);
  return jsonResponse({
    by_provider: byProvider.data ?? [],
    by_model: byModel.data ?? [],
    events: [],
    ranged: false,
  });
}

async function handleSyncUsage(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.sync_usage>,
) {
  await requirePermission(serviceClient, userId, "ai.providers.sync");
  const { provider_id } = input;
  const { data: provider } = await serviceClient
    .from("ai_providers")
    .select("provider_type, name")
    .eq("id", provider_id)
    .maybeSingle();
  if (!provider) return jsonResponse({ error: "Provider nie znaleziony" }, 404);

  const jobId = await startSyncJob(serviceClient, provider_id, "sync_usage", userId);
  // No native provider supports an admin-key-free aggregate usage endpoint yet,
  // so usage is sourced via the ingestion RPC (record_usage). This sync records
  // a partial job so the operator sees that automatic import is not available
  // for this provider type — rather than fabricating numbers.
  const result = {
    success: true,
    rows_imported: 0,
    note: "Automatyczny import zużycia niedostępny dla tego typu providera — użyj ingestion (record_usage).",
    provider_type: provider.provider_type,
  };
  await finishSyncJob(serviceClient, jobId, "partial", result);
  await writeAudit(serviceClient, userId, "ai_model_usage.synced", provider_id, result);
  return jsonResponse(result);
}

async function handleUpdateProviderModel(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.update_provider_model>,
) {
  await requirePermission(serviceClient, userId, "ai.models.manage");
  const { provider_id, model_id, ...fields } = input;
  const update: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) update[key] = value;
  }
  if (Object.keys(update).length === 0) return jsonResponse({ success: true });

  const { data, error } = await serviceClient
    .from("ai_provider_models")
    .update(update)
    .eq("provider_id", provider_id)
    .eq("model_id", model_id)
    .select("id")
    .maybeSingle();
  if (error) return jsonResponse({ error: error.message }, 500);
  if (!data) return jsonResponse({ error: "Model nie znaleziony" }, 404);

  await writeAudit(serviceClient, userId, "ai_provider_model.updated", data.id, {
    provider_id,
    model_id,
    fields: Object.keys(update),
  });
  return jsonResponse({ success: true, id: data.id });
}

async function handleUpsertModelPricing(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
  input: z.infer<typeof actionSchemas.upsert_model_pricing>,
) {
  await requirePermission(serviceClient, userId, "ai.pricing.manage");
  const now = new Date().toISOString();
  const { provider_id, model_id } = input;

  const { data: model } = await serviceClient
    .from("ai_provider_models")
    .select("id")
    .eq("provider_id", provider_id)
    .eq("model_id", model_id)
    .maybeSingle();
  if (!model) return jsonResponse({ error: "Model nie znaleziony" }, 404);

  const rows = input.pricing.map((row) => ({
    provider_id,
    model_id,
    unit_type: row.unit_type,
    price: row.price,
    currency: row.currency.toUpperCase(),
    source: "manual",
    raw_pricing: { edited_manually_at: now },
  }));
  const submittedUnits = new Set(rows.map((row) => row.unit_type));
  const unitsToDelete = PRICING_UNIT_TYPES.filter((unit) => !submittedUnits.has(unit));

  if (unitsToDelete.length > 0) {
    const { error } = await serviceClient
      .from("ai_model_pricing")
      .delete()
      .eq("provider_id", provider_id)
      .eq("model_id", model_id)
      .in("unit_type", unitsToDelete);
    if (error) return jsonResponse({ error: error.message }, 500);
  }

  if (rows.length > 0) {
    const { error } = await serviceClient
      .from("ai_model_pricing")
      .upsert(rows, { onConflict: "provider_id,model_id,unit_type" });
    if (error) return jsonResponse({ error: error.message }, 500);
  }

  await writeAudit(serviceClient, userId, "ai_model_pricing.updated", model.id, {
    provider_id,
    model_id,
    unit_types: rows.map((row) => row.unit_type),
    removed_unit_types: unitsToDelete,
  });
  return jsonResponse({ success: true, total: rows.length });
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
      case "update_provider_model": return handleUpdateProviderModel(serviceClient, userId, input as z.infer<typeof actionSchemas.update_provider_model>);
      case "upsert_model_pricing":  return handleUpsertModelPricing(serviceClient, userId, input as z.infer<typeof actionSchemas.upsert_model_pricing>);
      case "list_registered_models":    return handleListRegisteredModels(serviceClient, userId, input as z.infer<typeof actionSchemas.list_registered_models>);
      case "upsert_registered_model":   return handleUpsertRegisteredModel(serviceClient, userId, input as z.infer<typeof actionSchemas.upsert_registered_model>);
      case "delete_registered_model":   return handleDeleteRegisteredModel(serviceClient, userId, input as z.infer<typeof actionSchemas.delete_registered_model>);
      case "reorder_registered_models": return handleReorderRegisteredModels(serviceClient, userId, input as z.infer<typeof actionSchemas.reorder_registered_models>);
      case "record_usage":              return handleRecordUsage(serviceClient, userId, input as z.infer<typeof actionSchemas.record_usage>);
      case "get_usage_summary":         return handleGetUsageSummary(serviceClient, userId, input as z.infer<typeof actionSchemas.get_usage_summary>);
      case "sync_usage":                return handleSyncUsage(serviceClient, userId, input as z.infer<typeof actionSchemas.sync_usage>);
      default:
        return jsonResponse({ error: "Nieznana akcja" }, 400);
    }
  } catch (err) {
    if (err instanceof AuthError) return jsonResponse({ error: err.message }, err.status);
    const msg = err instanceof Error ? err.message : "Wewnętrzny błąd serwera";
    return jsonResponse({ error: msg }, 500);
  }
});
