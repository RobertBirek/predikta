// Types for the AI Providers section.

export type AiProviderType =
  | "openai_native"
  | "openai_compatible"
  | "anthropic_native"
  | "google_native"
  | "azure_openai"
  | "local_runtime"
  | "custom";

export type AiProviderStatus =
  | "draft"
  | "connected"
  | "degraded"
  | "sync_failed"
  | "disabled"
  | "secret_missing"
  | "quota_warning"
  | "quota_exceeded"
  | "unsupported";

export type SyncSchedule = "manual" | "hourly" | "daily";
export type BudgetOverflowMode = "warn" | "block";
export type BillingMode = "metered" | "subscription" | "credits" | "prepaid" | "free";

// Functional sections a model can be registered into (ai_model_registry.category).
export type ModelCategory = "chat" | "embedding" | "search" | "rerank" | "voice_tts" | "voice_stt" | "image" | "vision";
export type ModelLifecycleStatus = "active" | "legacy" | "deprecated" | "unavailable" | "unknown";
export type ModelModality = "text" | "image" | "audio" | "video" | "embeddings";
// Matches ai_model_pricing.unit_type CHECK constraint in DB.
// Prices are stored "per 1M tokens" for token-based types, "per request/image/minute" for others.
export type PricingUnitType =
  | "input_token"
  | "cached_input_token"
  | "output_token"
  | "batch_input_token"
  | "batch_output_token"
  | "request"
  | "image"
  | "audio_minute"
  | "video_second"
  | "search_query"
  | "tool_call"
  | "credit"
  | "other";

export type PricingSource = "provider_api" | "public_parser" | "manual" | "compatible_aggregator";
export type SyncJobType =
  "test_connection" | "sync_models" | "sync_pricing" | "sync_limits" | "sync_usage" | "sync_fx_rates" | "sync_all";
export type SyncJobStatus = "pending" | "running" | "success" | "failed" | "partial";

export type ConnectionTestResult = {
  checked_at: string | null;
  success: boolean | null;
  latency_ms: number | null;
  error_code: string | null;
  error_message: string | null;
  last_success_at: string | null;
  last_failure_at: string | null;
};

export type AiProvider = {
  id: string;
  name: string;
  provider_type: AiProviderType;
  status: AiProviderStatus;
  description: string;
  base_url: string;
  is_enabled: boolean;
  masked_secret: string | null;
  organization_id?: string;
  project_id?: string;
  workspace_id?: string;
  region?: string;
  deployment_name?: string;
  default_currency: string;
  billing_mode: BillingMode;
  budget_monthly: number;
  budget_monthly_pln: number;
  budget_used: number | null;
  budget_used_pln: number;
  budget_warning_threshold: 70 | 85 | 95;
  budget_overflow_mode: BudgetOverflowMode;
  sync_models: boolean;
  sync_pricing: boolean;
  sync_limits: boolean;
  sync_schedule: SyncSchedule;
  connection: ConnectionTestResult;
  last_models_sync_at: string | null;
  last_pricing_sync_at: string | null;
  model_count: number;
  created_at: string;
  updated_at: string;
};

export type AiProviderModel = {
  id: string;
  provider_id: string;
  model_id: string;
  display_name: string;
  lifecycle_status: ModelLifecycleStatus;
  modalities: ModelModality[];
  input_modalities?: ModelModality[];
  output_modalities?: ModelModality[];
  context_window: number | null;
  max_output_tokens: number | null;
  speed_tier?: string | null;
  knowledge_cutoff?: string | null;
  reasoning_supported?: boolean;
  reasoning_token_support?: boolean;
  cache_supported?: boolean;
  supports_tools: boolean;
  supports_json: boolean;
  supports_vision: boolean;
  is_default: boolean;
  last_seen_at: string | null;
  capabilities?: Record<string, unknown>;
  raw_metadata?: Record<string, unknown>;
  // Heuristic sections this model fits (set during sync_models). May be empty for
  // older syncs or unclassifiable/utility models.
  categories?: ModelCategory[];
};

// One row per (provider_id, model_id, unit_type). price is "per 1M tokens" for token types.
export type AiProviderPricing = {
  id: string;
  provider_id: string;
  model_id: string;
  valid_to?: string | null;
  unit_type: PricingUnitType;
  price: number;
  currency: string;
  price_pln: number | null;
  fx_rate: number | null;
  fx_rate_date: string | null;
  source: string;
  updated_at: string;
};

export type AiSyncJob = {
  id: string;
  provider_id: string;
  job_type: SyncJobType;
  status: SyncJobStatus;
  started_at: string;
  finished_at: string | null;
  error_message: string | null;
};

// One row of ai_model_registry — a provider model assigned to a section with a
// manual fallback priority (lower = higher; first enabled in a category = primary).
export type RegisteredModel = {
  id: string;
  category: ModelCategory;
  provider_id: string;
  source_model_id: string;
  display_name: string;
  is_enabled: boolean;
  priority: number;
  params: Record<string, unknown>;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

// Aggregated usage per (provider, model, category) — ai_model_usage_totals view.
export type ModelUsageTotals = {
  provider_id: string;
  model_id: string;
  category: string | null;
  input_tokens: number;
  output_tokens: number;
  cached_input_tokens: number;
  requests: number;
  credits_used: number;
  cost_native: number;
  cost_pln: number;
  events: number;
  last_used_at: string | null;
};

// Aggregated usage per provider — ai_provider_usage_totals view.
export type ProviderUsageTotals = {
  provider_id: string;
  input_tokens: number;
  output_tokens: number;
  cached_input_tokens: number;
  requests: number;
  credits_used: number;
  cost_pln: number;
  events: number;
  last_used_at: string | null;
};

export type AiRuntimeMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type AiRuntimeInvokeInput = {
  consent_given: boolean;
  category: ModelCategory;
  input?: string;
  messages?: AiRuntimeMessage[];
  params?: Record<string, unknown>;
  idempotency_key?: string;
  metadata?: Record<string, unknown>;
};

export type AiRuntimeInvokeResult = {
  success: boolean;
  output?: string;
  provider_id?: string;
  model_id?: string;
  registered_model_id?: string;
  usage?: {
    input_tokens: number;
    output_tokens: number;
    requests: number;
  };
  usage_id?: string | null;
  error?: string;
  error_code?: string;
  trace?: Array<Record<string, unknown>>;
};
