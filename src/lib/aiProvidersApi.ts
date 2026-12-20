import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type {
  AiProvider,
  AiProviderModel,
  AiProviderPricing,
  AiProviderStatus,
  AiProviderType,
  AiRuntimeInvokeInput,
  AiRuntimeInvokeResult,
  BillingMode,
  BudgetOverflowMode,
  ModelCategory,
  ModelUsageTotals,
  ProviderUsageTotals,
  RegisteredModel,
  SyncSchedule,
} from "@/features/ai-providers/types";

export type { AiProviderModel, AiProviderPricing };

export const BILLING_MODES = ["metered", "subscription", "credits", "prepaid", "free"] as const;
export const MODEL_CATEGORIES = [
  "chat",
  "embedding",
  "search",
  "rerank",
  "voice_tts",
  "voice_stt",
  "image",
  "vision",
] as const;
export const MODEL_MODALITIES = ["text", "image", "audio", "video", "embeddings"] as const;
export const PRICING_UNIT_TYPES = [
  "input_token",
  "cached_input_token",
  "output_token",
  "batch_input_token",
  "batch_output_token",
  "request",
  "image",
  "audio_minute",
  "video_second",
  "search_query",
  "tool_call",
  "credit",
  "other",
] as const;

// ─── Types ───────────────────────────────────────────────────────────────────

export const PROVIDER_TYPES = [
  "openai_native",
  "openai_compatible",
  "anthropic_native",
  "google_native",
  "azure_openai",
  "local_runtime",
  "custom",
] as const;

export const PROVIDER_STATUSES = [
  "draft",
  "connected",
  "degraded",
  "sync_failed",
  "disabled",
  "quota_warning",
  "quota_exceeded",
  "secret_missing",
  "unsupported",
] as const;

export type ProviderType = (typeof PROVIDER_TYPES)[number];
export type ProviderStatus = (typeof PROVIDER_STATUSES)[number];

// Matches the ai_providers_safe view (no secret_ref)
export type AiProviderSafe = {
  id: string;
  name: string;
  description: string;
  provider_type: ProviderType;
  base_url: string | null;
  is_enabled: boolean;
  status: ProviderStatus;
  default_currency: string;
  billing_mode: BillingMode;
  organization_id: string | null;
  project_id: string | null;
  workspace_id: string | null;
  region: string | null;
  azure_deployment_name: string | null;
  config: Record<string, unknown>;
  last_connection_status: string | null;
  last_connection_checked_at: string | null;
  last_connection_error: string | null;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_models_sync_at: string | null;
  last_pricing_sync_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  has_secret: boolean;
  budget_monthly?: number | null;
  budget_monthly_pln?: number | null;
  budget_used?: number | null;
  budget_used_pln?: number | null;
  budget_warning_threshold?: 70 | 85 | 95 | null;
  budget_overflow_mode?: BudgetOverflowMode | null;
  budget_hard_limit_enabled?: boolean | null;
};

export type SyncJob = {
  id: string;
  provider_id: string | null;
  job_type: string;
  status: string;
  started_at: string | null;
  finished_at: string | null;
  error_code: string | null;
  error_message: string | null;
  result: Record<string, unknown>;
  created_at: string;
};

export type ConnectionTestResult = {
  success: boolean;
  status: string;
  latency_ms: number | null;
  error_code?: string | null;
  error_message?: string | null;
};

// ─── Zod schemas for forms ───────────────────────────────────────────────────

const providerConfig = z.object({
  sync_models: z.boolean().optional(),
  sync_pricing: z.boolean().optional(),
  sync_limits: z.boolean().optional(),
  sync_schedule: z.enum(["manual", "hourly", "daily"]).optional(),
  budget_monthly: z.number().nonnegative().optional(),
  budget_monthly_pln: z.number().nonnegative().optional(),
  budget_warning_threshold: z.union([z.literal(70), z.literal(85), z.literal(95)]).optional(),
  budget_overflow_mode: z.enum(["warn", "block"]).optional(),
});

const providerFields = z.object({
  name: z.string().trim().min(1, "Nazwa jest wymagana").max(120),
  description: z.string().max(500),
  provider_type: z.enum(PROVIDER_TYPES, { error: "Wybierz typ providera" }),
  base_url: z.string().url("Nieprawidłowy URL").nullable().optional(),
  api_key: z.string().optional(),
  organization_id: z.string().max(200).nullable().optional(),
  project_id: z.string().max(200).nullable().optional(),
  workspace_id: z.string().max(200).nullable().optional(),
  region: z.string().max(100).nullable().optional(),
  azure_deployment_name: z.string().max(200).nullable().optional(),
  config: providerConfig.strict(),
  default_currency: z.string().length(3, "Waluta musi być 3-literowym kodem ISO 4217"),
  billing_mode: z.enum(BILLING_MODES),
  is_enabled: z.boolean(),
});

export const createProviderSchema = providerFields.extend({
  description: providerFields.shape.description.default(""),
  config: providerFields.shape.config.default({}),
  default_currency: providerFields.shape.default_currency.default("USD"),
  billing_mode: providerFields.shape.billing_mode.default("metered"),
  is_enabled: providerFields.shape.is_enabled.default(false),
});
export const updateProviderSchema = providerFields.partial().omit({ provider_type: true });

export type CreateProviderInput = z.infer<typeof createProviderSchema>;
export type UpdateProviderInput = z.infer<typeof updateProviderSchema>;

const nullablePositiveIntSchema = z.number().int().positive().nullable().optional();

export const updateProviderModelSchema = z.object({
  provider_id: z.string().uuid(),
  model_id: z.string().min(1).max(200),
  display_name: z.string().trim().max(200).optional(),
  lifecycle_status: z.enum(["active", "legacy", "deprecated", "unavailable", "unknown"]).optional(),
  modalities: z.array(z.enum(MODEL_MODALITIES)).optional(),
  input_modalities: z.array(z.enum(MODEL_MODALITIES)).optional(),
  output_modalities: z.array(z.enum(MODEL_MODALITIES)).optional(),
  context_window: nullablePositiveIntSchema,
  max_output_tokens: nullablePositiveIntSchema,
  speed_tier: z.string().trim().max(80).nullable().optional(),
  knowledge_cutoff: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Użyj formatu RRRR-MM-DD")
    .nullable()
    .optional(),
  reasoning_supported: z.boolean().optional(),
  reasoning_token_support: z.boolean().optional(),
  cache_supported: z.boolean().optional(),
  supports_tools: z.boolean().optional(),
  supports_json: z.boolean().optional(),
  supports_vision: z.boolean().optional(),
  is_default: z.boolean().optional(),
  capabilities: z.record(z.string(), z.unknown()).optional(),
});

export const upsertProviderModelPricingSchema = z.object({
  provider_id: z.string().uuid(),
  model_id: z.string().min(1).max(200),
  pricing: z
    .array(
      z.object({
        unit_type: z.enum(PRICING_UNIT_TYPES),
        price: z.number().min(0),
        currency: z.string().trim().length(3).default("USD"),
      }),
    )
    .max(PRICING_UNIT_TYPES.length),
});

export type UpdateProviderModelInput = z.infer<typeof updateProviderModelSchema>;
export type UpsertProviderModelPricingInput = z.infer<typeof upsertProviderModelPricingSchema>;

// ─── Adapter: AiProviderSafe → AiProvider (UI type) ─────────────────────────

export function adaptSafeToProvider(safe: AiProviderSafe, modelCount = 0): AiProvider {
  const cfg = (safe.config as Record<string, unknown>) ?? {};
  return {
    id: safe.id,
    name: safe.name,
    provider_type: safe.provider_type as AiProviderType,
    status: (safe.status ?? "draft") as AiProviderStatus,
    description: safe.description,
    base_url: safe.base_url ?? "",
    is_enabled: safe.is_enabled,
    masked_secret: safe.has_secret ? "●●●●●●●●" : null,
    organization_id: safe.organization_id ?? undefined,
    project_id: safe.project_id ?? undefined,
    workspace_id: safe.workspace_id ?? undefined,
    region: safe.region ?? undefined,
    deployment_name: safe.azure_deployment_name ?? undefined,
    default_currency: safe.default_currency,
    billing_mode: (safe.billing_mode ?? "metered") as BillingMode,
    budget_monthly: Number(safe.budget_monthly ?? (cfg.budget_monthly as number) ?? 0),
    budget_monthly_pln: Number(safe.budget_monthly_pln ?? (cfg.budget_monthly_pln as number) ?? 0),
    budget_used: safe.budget_used == null ? null : Number(safe.budget_used),
    budget_used_pln: Number(safe.budget_used_pln ?? 0),
    budget_warning_threshold: (safe.budget_warning_threshold ?? (cfg.budget_warning_threshold as number) ?? 85) as
      70 | 85 | 95,
    budget_overflow_mode: (safe.budget_overflow_mode ??
      (cfg.budget_overflow_mode as BudgetOverflowMode) ??
      "warn") as BudgetOverflowMode,
    sync_models: (cfg.sync_models as boolean) ?? true,
    sync_pricing: (cfg.sync_pricing as boolean) ?? true,
    sync_limits: (cfg.sync_limits as boolean) ?? false,
    sync_schedule: (cfg.sync_schedule as SyncSchedule) ?? "manual",
    connection: {
      checked_at: safe.last_connection_checked_at,
      success: safe.last_connection_status === "connected" ? true : safe.last_connection_status === null ? null : false,
      latency_ms: null,
      error_code: null,
      error_message: safe.last_connection_error,
      last_success_at: safe.last_success_at,
      last_failure_at: safe.last_failure_at,
    },
    last_models_sync_at: safe.last_models_sync_at,
    last_pricing_sync_at: safe.last_pricing_sync_at,
    model_count: modelCount,
    created_at: safe.created_at,
    updated_at: safe.updated_at,
  };
}

// ─── Helper: ensure secret_ref is never returned ─────────────────────────────

export function sanitizeAiProviderRow(row: Record<string, unknown>): AiProviderSafe {
  const config = providerConfig.safeParse(row.config);
  const {
    secret_ref: _stripped,
    api_key: _stripped2,
    ...safe
  } = row as Record<string, unknown> & { secret_ref?: unknown; api_key?: unknown };
  return {
    ...(safe as Omit<AiProviderSafe, "has_secret">),
    config: config.success ? config.data : {},
    has_secret: Boolean(row.has_secret),
  };
}

// ─── API helpers ──────────────────────────────────────────────────────────────

async function invokeAiProviders(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.functions.invoke("ai-providers", { body });
  if (error) {
    // supabase-js zwraca generyczne "non-2xx status code"; prawdziwy komunikat
    // funkcji jest w body odpowiedzi (error.context: Response). Wyciągamy go.
    let detail = error.message;
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const payload = (await ctx.clone().json()) as { error?: unknown; details?: unknown };
        if (payload?.error) detail = typeof payload.error === "string" ? payload.error : JSON.stringify(payload.error);
        if (payload?.details) detail += ` — ${JSON.stringify(payload.details)}`;
      } catch {
        try {
          const text = await ctx.clone().text();
          if (text) detail = text;
        } catch {
          /* ignore */
        }
      }
    }
    throw new Error(detail);
  }
  if ((data as Record<string, unknown>)?.error) throw new Error((data as Record<string, unknown>).error as string);
  return data as Record<string, unknown>;
}

async function invokeEdgeFunction(
  functionName: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.functions.invoke(functionName, { body });
  if (error) {
    let detail = error.message;
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const payload = (await ctx.clone().json()) as { error?: unknown; details?: unknown };
        if (payload?.error) detail = typeof payload.error === "string" ? payload.error : JSON.stringify(payload.error);
        if (payload?.details) detail += ` — ${JSON.stringify(payload.details)}`;
      } catch {
        try {
          const text = await ctx.clone().text();
          if (text) detail = text;
        } catch {
          /* ignore */
        }
      }
    }
    throw new Error(detail);
  }
  if ((data as Record<string, unknown>)?.error) throw new Error((data as Record<string, unknown>).error as string);
  return data as Record<string, unknown>;
}

// ─── Read functions ───────────────────────────────────────────────────────────

export async function listAiProviders(filters?: {
  search?: string;
  provider_type?: string;
  status?: string;
  page?: number;
  page_size?: number;
}): Promise<{ data: AiProviderSafe[]; total: number }> {
  const result = await invokeAiProviders({ action: "list_providers", ...(filters ?? {}) });
  const data = (result.data as Array<Record<string, unknown>> | undefined) ?? [];
  return {
    data: data.map((row) => sanitizeAiProviderRow(row)),
    total: Number(result.total ?? 0),
  };
}

export async function getAiProvider(id: string): Promise<{
  provider: AiProviderSafe;
  models: AiProviderModel[];
  sync_jobs: SyncJob[];
  pricing: AiProviderPricing[];
  pricingComplete: boolean;
}> {
  const result = await invokeAiProviders({ action: "get_provider", provider_id: id });
  const raw = result as {
    provider: Record<string, unknown>;
    models: AiProviderModel[];
    sync_jobs: SyncJob[];
    pricing: AiProviderPricing[];
    pricing_count?: number;
  };
  return {
    provider: sanitizeAiProviderRow(raw.provider),
    models: raw.models ?? [],
    sync_jobs: raw.sync_jobs ?? [],
    pricing: raw.pricing ?? [],
    pricingComplete: Array.isArray(raw.pricing) && raw.pricing.length === raw.pricing_count,
  };
}

// ─── Write functions ──────────────────────────────────────────────────────────

export async function createAiProvider(input: CreateProviderInput): Promise<{ id: string }> {
  const validated = createProviderSchema.parse(input);
  const result = await invokeAiProviders({ action: "create_provider", ...validated });
  return { id: result.id as string };
}

export async function updateAiProvider(providerId: string, input: UpdateProviderInput): Promise<void> {
  const validated = updateProviderSchema.parse(input);
  await invokeAiProviders({ action: "update_provider", provider_id: providerId, ...validated });
}

export async function rotateAiProviderSecret(providerId: string, apiKey: string): Promise<void> {
  await invokeAiProviders({ action: "rotate_secret", provider_id: providerId, api_key: apiKey });
}

export async function deleteAiProvider(providerId: string): Promise<void> {
  await invokeAiProviders({ action: "delete_provider", provider_id: providerId });
}

export async function testAiProviderConnection(providerId: string): Promise<ConnectionTestResult> {
  const result = await invokeAiProviders({ action: "test_connection", provider_id: providerId });
  return result as unknown as ConnectionTestResult;
}

export async function syncAiProviderModels(providerId: string): Promise<Record<string, unknown>> {
  const result = await invokeAiProviders({ action: "sync_models", provider_id: providerId });
  if (result.success === false) throw new Error("Nie udało się pobrać modeli. Sprawdź połączenie z dostawcą.");
  return result;
}

export async function syncAiProviderPricing(providerId: string): Promise<Record<string, unknown>> {
  return invokeAiProviders({ action: "sync_pricing", provider_id: providerId });
}

export async function updateProviderModel(input: UpdateProviderModelInput): Promise<void> {
  const validated = updateProviderModelSchema.parse(input);
  await invokeAiProviders({ action: "update_provider_model", ...validated });
}

export async function upsertProviderModelPricing(input: UpsertProviderModelPricingInput): Promise<void> {
  const validated = upsertProviderModelPricingSchema.parse(input);
  await invokeAiProviders({ action: "upsert_model_pricing", ...validated });
}

export async function syncFxRates(currencies?: string[]): Promise<Record<string, unknown>> {
  return invokeAiProviders({ action: "sync_fx_rates", currencies });
}

// ─── Price PLN calculation ────────────────────────────────────────────────────

export function calculatePricePln(price: number, fxRate: number | null): number | null {
  if (fxRate === null || fxRate <= 0) return null;
  return price * fxRate;
}

// ─── AI Models registry ─────────────────────────────────────────────────────

export const upsertRegisteredModelSchema = z.object({
  id: z.string().uuid().optional(),
  category: z.enum(MODEL_CATEGORIES, { error: "Wybierz sekcję" }),
  provider_id: z.string().uuid("Wybierz providera"),
  source_model_id: z.string().min(1, "Wybierz model").max(200),
  display_name: z.string().max(200).optional().default(""),
  params: z.record(z.string(), z.unknown()).optional().default({}),
  notes: z.string().max(1000).nullable().optional(),
  is_enabled: z.boolean().optional().default(true),
});

export type UpsertRegisteredModelInput = z.infer<typeof upsertRegisteredModelSchema>;

export async function listRegisteredModels(category?: ModelCategory): Promise<RegisteredModel[]> {
  const result = await invokeAiProviders({ action: "list_registered_models", ...(category ? { category } : {}) });
  return (result.data as RegisteredModel[]) ?? [];
}

export async function upsertRegisteredModel(input: UpsertRegisteredModelInput): Promise<{ id: string }> {
  const validated = upsertRegisteredModelSchema.parse(input);
  const result = await invokeAiProviders({ action: "upsert_registered_model", ...validated });
  return { id: result.id as string };
}

export async function deleteRegisteredModel(id: string): Promise<void> {
  await invokeAiProviders({ action: "delete_registered_model", id });
}

export async function reorderRegisteredModels(category: ModelCategory, orderedIds: string[]): Promise<void> {
  await invokeAiProviders({ action: "reorder_registered_models", category, ordered_ids: orderedIds });
}

// ─── AI usage ───────────────────────────────────────────────────────────────

export async function getUsageSummary(range?: { from?: string; to?: string }): Promise<{
  by_provider: ProviderUsageTotals[];
  by_model: ModelUsageTotals[];
  events: Array<Record<string, unknown>>;
  history: Array<{
    started_at: string;
    feature: string;
    model_id: string;
    fallback_reason: string | null;
    outcome: string;
  }>;
  ranged: boolean;
}> {
  const result = await invokeAiProviders({ action: "get_usage_summary", ...(range ?? {}) });
  return {
    by_provider: (result.by_provider as ProviderUsageTotals[]) ?? [],
    by_model: (result.by_model as ModelUsageTotals[]) ?? [],
    events: (result.events as Array<Record<string, unknown>>) ?? [],
    history: Array.isArray(result.history) ? result.history : [],
    ranged: Boolean(result.ranged),
  };
}

export async function recordUsage(input: {
  provider_id: string;
  model_id: string;
  category?: ModelCategory;
  input_tokens?: number;
  output_tokens?: number;
  cached_input_tokens?: number;
  requests?: number;
  credits_used?: number;
  cost_native?: number | null;
  currency?: string;
  source?: "ingestion" | "manual";
  external_ref?: string | null;
  occurred_at?: string;
}): Promise<{ id: string }> {
  const result = await invokeAiProviders({ action: "record_usage", ...input });
  return { id: result.id as string };
}

export async function syncProviderUsage(providerId: string): Promise<Record<string, unknown>> {
  return invokeAiProviders({ action: "sync_usage", provider_id: providerId });
}

// ─── AI runtime ──────────────────────────────────────────────────────────────

export async function invokeAiRuntime(input: AiRuntimeInvokeInput): Promise<AiRuntimeInvokeResult> {
  const result = await invokeEdgeFunction("ai-runtime", { action: "invoke", ...input });
  return result as AiRuntimeInvokeResult;
}
