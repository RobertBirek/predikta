// Types for the AI Providers section.

export type AiProviderType =
  | 'openai_native'
  | 'openai_compatible'
  | 'anthropic_native'
  | 'google_native'
  | 'azure_openai'
  | 'local_runtime'
  | 'custom';

export type AiProviderStatus =
  | 'draft'
  | 'connected'
  | 'degraded'
  | 'sync_failed'
  | 'disabled'
  | 'secret_missing'
  | 'quota_warning'
  | 'quota_exceeded'
  | 'unsupported';

export type SyncSchedule = 'manual' | 'hourly' | 'daily';
export type BudgetOverflowMode = 'warn' | 'block';
export type ModelLifecycleStatus = 'active' | 'legacy' | 'deprecated' | 'unavailable' | 'unknown';
export type ModelModality = 'text' | 'image' | 'audio' | 'video' | 'embeddings';
// Matches ai_model_pricing.unit_type CHECK constraint in DB.
// Prices are stored "per 1M tokens" for token-based types, "per request/image/minute" for others.
export type PricingUnitType =
  | 'input_token' | 'cached_input_token' | 'output_token'
  | 'batch_input_token' | 'batch_output_token'
  | 'request' | 'image' | 'audio_minute' | 'video_second'
  | 'search_query' | 'tool_call' | 'credit' | 'other';

export type PricingSource = 'provider_api' | 'public_parser' | 'manual' | 'compatible_aggregator';
export type SyncJobType = 'test_connection' | 'sync_models' | 'sync_pricing' | 'sync_limits';
export type SyncJobStatus = 'pending' | 'running' | 'success' | 'failed';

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
  extra_headers?: Record<string, string>;
  default_currency: string;
  budget_monthly: number;
  budget_monthly_pln: number;
  budget_used: number;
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
  context_window: number | null;
  max_output_tokens: number | null;
  supports_tools: boolean;
  supports_json: boolean;
  supports_vision: boolean;
  is_default: boolean;
  last_seen_at: string | null;
};

// One row per (provider_id, model_id, unit_type). price is "per 1M tokens" for token types.
export type AiProviderPricing = {
  id: string;
  provider_id: string;
  model_id: string;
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
