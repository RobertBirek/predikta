import type {
  AiProviderStatus,
  AiProviderType,
  BillingMode,
  BudgetOverflowMode,
  ModelCategory,
  ModelLifecycleStatus,
  PricingSource,
  PricingUnitType,
  SyncJobStatus,
  SyncJobType,
  SyncSchedule,
} from './types';

export const PROVIDER_TYPE_LABELS: Record<AiProviderType, string> = {
  openai_native: 'OpenAI (natywny)',
  openai_compatible: 'OpenAI Compatible',
  anthropic_native: 'Anthropic (natywny)',
  google_native: 'Google Gemini (natywny)',
  azure_openai: 'Azure OpenAI',
  local_runtime: 'Local Runtime',
  custom: 'Custom REST',
};

const AMBER_BADGE = 'border-transparent bg-amber-500 text-white hover:bg-amber-500/80';

export const PROVIDER_STATUS_LABELS: Record<AiProviderStatus, { label: string; tone: 'default' | 'secondary' | 'destructive' | 'outline'; className?: string }> = {
  draft: { label: 'Szkic', tone: 'outline' },
  connected: { label: 'Połączony', tone: 'default' },
  degraded: { label: 'Problem częściowy', tone: 'secondary', className: AMBER_BADGE },
  sync_failed: { label: 'Błąd synchronizacji', tone: 'destructive' },
  disabled: { label: 'Wyłączony', tone: 'secondary' },
  secret_missing: { label: 'Brak sekretu', tone: 'destructive' },
  quota_warning: { label: 'Ostrzeżenie limitu', tone: 'secondary', className: AMBER_BADGE },
  quota_exceeded: { label: 'Limit przekroczony', tone: 'destructive' },
  unsupported: { label: 'Nieobsługiwany', tone: 'outline' },
};

export const SYNC_SCHEDULE_LABELS: Record<SyncSchedule, string> = {
  manual: 'Ręcznie',
  hourly: 'Co godzinę',
  daily: 'Raz dziennie',
};

export const BUDGET_OVERFLOW_LABELS: Record<BudgetOverflowMode, string> = {
  warn: 'Tylko ostrzeżenie',
  block: 'Blokada przyszłego użycia providera',
};

export const BUDGET_THRESHOLDS = [70, 85, 95] as const;

export const CURRENCY_OPTIONS = ['USD', 'EUR', 'PLN', 'GBP', 'CHF'] as const;

export const MODEL_LIFECYCLE_LABELS: Record<ModelLifecycleStatus, string> = {
  active: 'Aktywny',
  legacy: 'Legacy',
  deprecated: 'Deprecated',
  unavailable: 'Niedostępny',
  unknown: 'Nieznany',
};

// All token prices are stored as "per 1M tokens" in the DB.
export const PRICING_UNIT_LABELS: Record<PricingUnitType, string> = {
  input_token: 'Wejście / 1M tokenów',
  cached_input_token: 'Wejście cache / 1M tokenów',
  output_token: 'Wyjście / 1M tokenów',
  batch_input_token: 'Batch wejście / 1M tokenów',
  batch_output_token: 'Batch wyjście / 1M tokenów',
  request: 'Za zapytanie',
  image: 'Za obraz',
  audio_minute: 'Za minutę audio',
  video_second: 'Za sekundę wideo',
  search_query: 'Za zapytanie search',
  tool_call: 'Za wywołanie narzędzia',
  credit: 'Za kredyt',
  other: 'Inne',
};

export const PRICING_SOURCE_LABELS: Record<PricingSource, string> = {
  provider_api: 'API providera',
  public_parser: 'Parser publicznego cennika',
  manual: 'Wpis ręczny administratora',
  compatible_aggregator: 'OpenAI-compatible agregator',
};

export const SYNC_JOB_TYPE_LABELS: Record<SyncJobType, string> = {
  test_connection: 'Test połączenia',
  sync_models: 'Synchronizacja modeli',
  sync_pricing: 'Synchronizacja cennika',
  sync_limits: 'Synchronizacja limitów',
  sync_usage: 'Synchronizacja zużycia',
  sync_fx_rates: 'Synchronizacja kursów walut',
  sync_all: 'Pełna synchronizacja',
};

export const SYNC_JOB_STATUS_LABELS: Record<SyncJobStatus, { label: string; tone: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  pending: { label: 'Oczekuje', tone: 'outline' },
  running: { label: 'W trakcie', tone: 'secondary' },
  success: { label: 'Sukces', tone: 'default' },
  failed: { label: 'Błąd', tone: 'destructive' },
  partial: { label: 'Częściowo', tone: 'secondary' },
};

export const BILLING_MODE_LABELS: Record<BillingMode, string> = {
  metered: 'Rozliczane wg użycia',
  subscription: 'Subskrypcja',
  credits: 'Kredyty',
  prepaid: 'Przedpłata',
  free: 'Darmowy',
};

// Model sections (ai_model_registry.category). `group` is the section heading in UI.
export const MODEL_CATEGORY_LABELS: Record<ModelCategory, { label: string; group: string }> = {
  chat:      { label: 'Chat / LLM',           group: 'Konwersacja' },
  embedding: { label: 'Embeddings',           group: 'Wektory' },
  search:    { label: 'Wyszukiwanie web',     group: 'Wyszukiwanie' },
  rerank:    { label: 'Rerank',               group: 'Wyszukiwanie' },
  voice_tts: { label: 'Synteza mowy (TTS)',   group: 'Głos' },
  voice_stt: { label: 'Transkrypcja (STT)',   group: 'Głos' },
  image:     { label: 'Generowanie obrazu',   group: 'Obraz' },
  vision:    { label: 'Analiza obrazu (Vision)', group: 'Obraz' },
};

// Stable display order of sections in the "Modele AI" tab.
export const MODEL_CATEGORY_ORDER: ModelCategory[] = [
  'chat', 'embedding', 'search', 'rerank', 'voice_tts', 'voice_stt', 'image', 'vision',
];

export const PROVIDER_TYPE_HELP: Partial<Record<AiProviderType, string>> = {
  openai_compatible:
    'Endpoint kompatybilny z OpenAI API (np. self-hosted vLLM, LiteLLM, agregator). Cennik często wymaga ręcznego wpisu lub parsera publicznego.',
  local_runtime:
    'Lokalny runtime (Ollama, LM Studio, llama.cpp). Cennik 0, ale wymaga konfiguracji base URL w sieci VPS.',
  azure_openai:
    'Wymaga nazwy deploymentu z Azure Portal. Sekret oraz region są obowiązkowe.',
  custom:
    'Dowolny REST API. Mapowanie modeli i cennika musi zostać wykonane ręcznie.',
};
