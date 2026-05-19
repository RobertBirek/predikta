// TODO(Codex): Zastąp ten in-memory mock realnymi zapytaniami do Supabase
// (tabele ai_providers / ai_provider_models / ai_provider_pricing / ai_provider_sync_jobs).
// UI jest zaprojektowany tak, by sygnatury funkcji się nie zmieniły — wystarczy podpiąć
// realne źródło danych za tymi funkcjami.

import type {
  AiProvider,
  AiProviderModel,
  AiProviderPricing,
  AiSyncJob,
} from './types';

const now = new Date();
const isoDaysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const isoHoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();

const PROVIDERS: AiProvider[] = [
  {
    id: 'prv_openai',
    name: 'OpenAI Production',
    provider_type: 'openai_native',
    status: 'connected',
    description: 'Główny provider OpenAI dla środowiska produkcyjnego.',
    base_url: 'https://api.openai.com/v1',
    is_enabled: true,
    masked_secret: 'sk-•••••••••••••••••••a91f',
    organization_id: 'org-XXXXXXXX',
    default_currency: 'USD',
    budget_monthly: 500,
    budget_monthly_pln: 2050,
    budget_used: 312.45,
    budget_used_pln: 1281.05,
    budget_warning_threshold: 85,
    budget_overflow_mode: 'warn',
    sync_models: true,
    sync_pricing: true,
    sync_limits: true,
    sync_schedule: 'daily',
    connection: {
      checked_at: isoHoursAgo(2),
      success: true,
      latency_ms: 184,
      error_code: null,
      error_message: null,
      last_success_at: isoHoursAgo(2),
      last_failure_at: isoDaysAgo(12),
    },
    last_models_sync_at: isoHoursAgo(8),
    last_pricing_sync_at: isoHoursAgo(8),
    model_count: 14,
    created_at: isoDaysAgo(45),
    updated_at: isoHoursAgo(2),
  },
  {
    id: 'prv_anthropic',
    name: 'Anthropic Claude',
    provider_type: 'anthropic_native',
    status: 'budget_warning',
    description: 'Anthropic Claude do długich kontekstów.',
    base_url: 'https://api.anthropic.com',
    is_enabled: true,
    masked_secret: 'sk-ant-•••••••••••••f72e',
    default_currency: 'USD',
    budget_monthly: 300,
    budget_monthly_pln: 1230,
    budget_used: 268,
    budget_used_pln: 1098.8,
    budget_warning_threshold: 85,
    budget_overflow_mode: 'block',
    sync_models: true,
    sync_pricing: true,
    sync_limits: false,
    sync_schedule: 'daily',
    connection: {
      checked_at: isoHoursAgo(5),
      success: true,
      latency_ms: 312,
      error_code: null,
      error_message: null,
      last_success_at: isoHoursAgo(5),
      last_failure_at: null,
    },
    last_models_sync_at: isoDaysAgo(1),
    last_pricing_sync_at: isoDaysAgo(1),
    model_count: 5,
    created_at: isoDaysAgo(30),
    updated_at: isoHoursAgo(5),
  },
  {
    id: 'prv_local',
    name: 'Local Ollama',
    provider_type: 'local_runtime',
    status: 'sync_error',
    description: 'Lokalny runtime na VPS — backup do testów.',
    base_url: 'http://10.0.0.4:11434',
    is_enabled: true,
    masked_secret: null,
    default_currency: 'PLN',
    budget_monthly: 0,
    budget_monthly_pln: 0,
    budget_used: 0,
    budget_used_pln: 0,
    budget_warning_threshold: 95,
    budget_overflow_mode: 'warn',
    sync_models: true,
    sync_pricing: false,
    sync_limits: false,
    sync_schedule: 'hourly',
    connection: {
      checked_at: isoHoursAgo(1),
      success: false,
      latency_ms: null,
      error_code: 'ECONNREFUSED',
      error_message: 'Brak odpowiedzi z http://10.0.0.4:11434 — sprawdź czy runtime jest uruchomiony.',
      last_success_at: isoDaysAgo(3),
      last_failure_at: isoHoursAgo(1),
    },
    last_models_sync_at: isoDaysAgo(3),
    last_pricing_sync_at: null,
    model_count: 3,
    created_at: isoDaysAgo(60),
    updated_at: isoHoursAgo(1),
  },
];

const MODELS: AiProviderModel[] = [
  {
    id: 'mdl_1', provider_id: 'prv_openai', model_id: 'gpt-5', display_name: 'GPT-5',
    lifecycle_status: 'active', modalities: ['text', 'image'], context_window: 200_000, max_output_tokens: 16_000,
    supports_tools: true, supports_json: true, supports_vision: true, is_default: true, last_seen_at: isoHoursAgo(8),
  },
  {
    id: 'mdl_2', provider_id: 'prv_openai', model_id: 'gpt-5-mini', display_name: 'GPT-5 mini',
    lifecycle_status: 'active', modalities: ['text'], context_window: 128_000, max_output_tokens: 8_000,
    supports_tools: true, supports_json: true, supports_vision: false, is_default: false, last_seen_at: isoHoursAgo(8),
  },
  {
    id: 'mdl_3', provider_id: 'prv_openai', model_id: 'gpt-4-turbo', display_name: 'GPT-4 Turbo',
    lifecycle_status: 'legacy', modalities: ['text'], context_window: 128_000, max_output_tokens: 4_096,
    supports_tools: true, supports_json: true, supports_vision: false, is_default: false, last_seen_at: isoHoursAgo(8),
  },
  {
    id: 'mdl_4', provider_id: 'prv_anthropic', model_id: 'claude-3-5-sonnet', display_name: 'Claude 3.5 Sonnet',
    lifecycle_status: 'active', modalities: ['text', 'image'], context_window: 200_000, max_output_tokens: 8_192,
    supports_tools: true, supports_json: false, supports_vision: true, is_default: true, last_seen_at: isoDaysAgo(1),
  },
  {
    id: 'mdl_5', provider_id: 'prv_local', model_id: 'llama3.1:70b', display_name: 'Llama 3.1 70B',
    lifecycle_status: 'unknown', modalities: ['text'], context_window: 32_000, max_output_tokens: 4_096,
    supports_tools: false, supports_json: false, supports_vision: false, is_default: true, last_seen_at: isoDaysAgo(3),
  },
];

const PRICING: AiProviderPricing[] = [
  {
    id: 'prc_1', provider_id: 'prv_openai', model_id: 'gpt-5', unit_type: 'per_1m_tokens',
    price_input: 2.5, price_output: 10, price_cached_input: 1.25, price_request: null, price_extra: null,
    currency: 'USD', price_input_pln: 10.25, price_output_pln: 41, fx_rate: 4.1, fx_rate_date: isoDaysAgo(1),
    source: 'provider_api', updated_at: isoHoursAgo(8),
  },
  {
    id: 'prc_2', provider_id: 'prv_openai', model_id: 'gpt-5-mini', unit_type: 'per_1m_tokens',
    price_input: 0.15, price_output: 0.6, price_cached_input: 0.075, price_request: null, price_extra: null,
    currency: 'USD', price_input_pln: 0.615, price_output_pln: 2.46, fx_rate: 4.1, fx_rate_date: isoDaysAgo(1),
    source: 'provider_api', updated_at: isoHoursAgo(8),
  },
  {
    id: 'prc_3', provider_id: 'prv_anthropic', model_id: 'claude-3-5-sonnet', unit_type: 'per_1m_tokens',
    price_input: 3, price_output: 15, price_cached_input: 0.3, price_request: null, price_extra: null,
    currency: 'USD', price_input_pln: 12.3, price_output_pln: 61.5, fx_rate: 4.1, fx_rate_date: isoDaysAgo(1),
    source: 'public_parser', updated_at: isoDaysAgo(1),
  },
  {
    id: 'prc_4', provider_id: 'prv_local', model_id: 'llama3.1:70b', unit_type: 'per_1m_tokens',
    price_input: 0, price_output: 0, price_cached_input: null, price_request: null, price_extra: null,
    currency: 'PLN', price_input_pln: 0, price_output_pln: 0, fx_rate: 1, fx_rate_date: isoDaysAgo(3),
    source: 'manual', updated_at: isoDaysAgo(3),
  },
];

const SYNC_JOBS: AiSyncJob[] = [
  { id: 'job_1', provider_id: 'prv_openai', job_type: 'sync_models', status: 'success', started_at: isoHoursAgo(8), finished_at: isoHoursAgo(8), error_message: null },
  { id: 'job_2', provider_id: 'prv_openai', job_type: 'sync_pricing', status: 'success', started_at: isoHoursAgo(8), finished_at: isoHoursAgo(8), error_message: null },
  { id: 'job_3', provider_id: 'prv_openai', job_type: 'test_connection', status: 'success', started_at: isoHoursAgo(2), finished_at: isoHoursAgo(2), error_message: null },
  { id: 'job_4', provider_id: 'prv_anthropic', job_type: 'sync_pricing', status: 'success', started_at: isoDaysAgo(1), finished_at: isoDaysAgo(1), error_message: null },
  { id: 'job_5', provider_id: 'prv_local', job_type: 'sync_models', status: 'failed', started_at: isoHoursAgo(1), finished_at: isoHoursAgo(1), error_message: 'ECONNREFUSED 10.0.0.4:11434' },
];

const sleep = (ms = 200) => new Promise<void>((r) => setTimeout(r, ms));

export async function listProviders(): Promise<AiProvider[]> {
  await sleep();
  return [...PROVIDERS];
}

export async function getProvider(id: string): Promise<AiProvider | null> {
  await sleep();
  return PROVIDERS.find((p) => p.id === id) ?? null;
}

export async function listModels(providerId: string): Promise<AiProviderModel[]> {
  await sleep();
  return MODELS.filter((m) => m.provider_id === providerId);
}

export async function listPricing(providerId: string): Promise<AiProviderPricing[]> {
  await sleep();
  return PRICING.filter((p) => p.provider_id === providerId);
}

export async function listSyncJobs(providerId: string): Promise<AiSyncJob[]> {
  await sleep();
  return SYNC_JOBS.filter((j) => j.provider_id === providerId).sort(
    (a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime(),
  );
}
