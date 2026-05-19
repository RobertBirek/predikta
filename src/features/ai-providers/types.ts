// Typy dla sekcji AI Providers.
// UWAGA: Backend jeszcze nie istnieje. Codex/Claude Code mają zaimplementować:
// - tabele: ai_providers, ai_provider_models, ai_provider_pricing, ai_provider_sync_jobs
// - sekret api_key w vault (w tabeli tylko secret_ref)
// - RLS: read = is_admin, manage = has_role(super_admin)
// - edge functions: ai-providers-test-connection, ai-providers-sync-models,
//   ai-providers-sync-pricing, ai-providers-rotate-secret
// - audyt przez audit_table_change z _sensitive_keys ['secret_ref','config']
// - historia zmian przez setting_history z setting_domain='ai_providers'

export type AiProviderType =
  | 'openai_native'
  | 'openai_compatible'
  | 'anthropic_native'
  | 'google_gemini_native'
  | 'azure_openai'
  | 'local_runtime'
  | 'custom_rest';

export type AiProviderStatus =
  | 'draft'
  | 'connected'
  | 'partial_problem'
  | 'sync_error'
  | 'disabled'
  | 'missing_secret'
  | 'budget_warning'
  | 'budget_exceeded';

export type SyncSchedule = 'manual' | 'hourly' | 'daily';
export type BudgetOverflowMode = 'warn' | 'block';
export type ModelLifecycleStatus = 'active' | 'legacy' | 'deprecated' | 'unavailable' | 'unknown';
export type ModelModality = 'text' | 'image' | 'audio' | 'video' | 'embeddings';
export type PricingUnit = 'per_1k_tokens' | 'per_1m_tokens' | 'per_request' | 'per_image' | 'per_second_audio';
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

export type AiProviderPricing = {
  id: string;
  provider_id: string;
  model_id: string;
  unit_type: PricingUnit;
  price_input: number | null;
  price_output: number | null;
  price_cached_input: number | null;
  price_request: number | null;
  price_extra: number | null;
  extra_label?: string;
  currency: string;
  price_input_pln: number | null;
  price_output_pln: number | null;
  fx_rate: number | null;
  fx_rate_date: string | null;
  source: PricingSource;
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
