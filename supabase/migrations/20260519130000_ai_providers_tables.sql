-- Phase 12: AI Providers Foundation — tables

-- ai_providers: one row per configured AI provider
CREATE TABLE public.ai_providers (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                        text NOT NULL,
  description                 text NOT NULL DEFAULT '',
  provider_type               text NOT NULL,
  base_url                    text,
  is_enabled                  boolean NOT NULL DEFAULT false,
  status                      text NOT NULL DEFAULT 'draft',
  default_currency            text NOT NULL DEFAULT 'USD',
  organization_id             text,
  project_id                  text,
  workspace_id                text,
  region                      text,
  azure_deployment_name       text,
  config                      jsonb NOT NULL DEFAULT '{}'::jsonb,
  secret_ref                  text,
  last_connection_status      text,
  last_connection_checked_at  timestamptz,
  last_connection_error       text,
  last_success_at             timestamptz,
  last_failure_at             timestamptz,
  last_models_sync_at         timestamptz,
  last_pricing_sync_at        timestamptz,
  created_by                  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ai_providers_provider_type_check CHECK (provider_type IN (
    'openai_native', 'openai_compatible', 'anthropic_native',
    'google_native', 'azure_openai', 'local_runtime', 'custom'
  )),
  CONSTRAINT ai_providers_status_check CHECK (status IN (
    'draft', 'connected', 'degraded', 'sync_failed', 'disabled',
    'quota_warning', 'quota_exceeded', 'secret_missing', 'unsupported'
  ))
);

CREATE TRIGGER update_ai_providers_updated_at
  BEFORE UPDATE ON public.ai_providers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ai_provider_models: models discovered or manually added for a provider
CREATE TABLE public.ai_provider_models (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id         uuid NOT NULL REFERENCES public.ai_providers(id) ON DELETE CASCADE,
  model_id            text NOT NULL,
  display_name        text NOT NULL DEFAULT '',
  lifecycle_status    text NOT NULL DEFAULT 'unknown',
  modalities          jsonb NOT NULL DEFAULT '[]'::jsonb,
  capabilities        jsonb NOT NULL DEFAULT '{}'::jsonb,
  context_window      integer,
  max_output_tokens   integer,
  supports_tools      boolean NOT NULL DEFAULT false,
  supports_json       boolean NOT NULL DEFAULT false,
  supports_vision     boolean NOT NULL DEFAULT false,
  is_available        boolean NOT NULL DEFAULT true,
  is_default          boolean NOT NULL DEFAULT false,
  raw_metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,
  first_seen_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at        timestamptz NOT NULL DEFAULT now(),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),

  UNIQUE (provider_id, model_id)
);

CREATE INDEX idx_ai_provider_models_provider_id ON public.ai_provider_models(provider_id);

CREATE TRIGGER update_ai_provider_models_updated_at
  BEFORE UPDATE ON public.ai_provider_models
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ai_model_pricing: pricing records per model/unit type
CREATE TABLE public.ai_model_pricing (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id     uuid NOT NULL REFERENCES public.ai_providers(id) ON DELETE CASCADE,
  model_id        text NOT NULL,
  unit_type       text NOT NULL,
  price           numeric(18,8) NOT NULL DEFAULT 0,
  currency        text NOT NULL DEFAULT 'USD',
  price_pln       numeric(18,8),
  fx_rate         numeric(18,8),
  fx_rate_date    date,
  source          text NOT NULL DEFAULT 'manual',
  source_url      text,
  raw_pricing     jsonb NOT NULL DEFAULT '{}'::jsonb,
  valid_from      timestamptz NOT NULL DEFAULT now(),
  valid_to        timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ai_model_pricing_unit_type_check CHECK (unit_type IN (
    'input_token', 'cached_input_token', 'output_token', 'request',
    'image', 'audio_minute', 'video_second', 'search_query', 'tool_call',
    'credit', 'batch_input_token', 'batch_output_token', 'other'
  ))
);

CREATE INDEX idx_ai_model_pricing_provider_model ON public.ai_model_pricing(provider_id, model_id);

CREATE TRIGGER update_ai_model_pricing_updated_at
  BEFORE UPDATE ON public.ai_model_pricing
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ai_provider_budgets: budget tracking per provider
CREATE TABLE public.ai_provider_budgets (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id                 uuid NOT NULL REFERENCES public.ai_providers(id) ON DELETE CASCADE,
  period                      text NOT NULL DEFAULT 'monthly',
  currency                    text NOT NULL DEFAULT 'PLN',
  budget_amount               numeric(18,4),
  budget_amount_pln           numeric(18,4),
  warning_threshold_percent   integer NOT NULL DEFAULT 85,
  hard_limit_enabled          boolean NOT NULL DEFAULT false,
  current_usage_amount        numeric(18,4) NOT NULL DEFAULT 0,
  current_usage_pln           numeric(18,4) NOT NULL DEFAULT 0,
  period_started_at           timestamptz,
  period_ends_at              timestamptz,
  updated_at                  timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ai_provider_budgets_warning_check CHECK (warning_threshold_percent BETWEEN 1 AND 100),
  UNIQUE (provider_id, period)
);

CREATE TRIGGER update_ai_provider_budgets_updated_at
  BEFORE UPDATE ON public.ai_provider_budgets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ai_provider_usage_snapshots: point-in-time usage captures
CREATE TABLE public.ai_provider_usage_snapshots (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id         uuid NOT NULL REFERENCES public.ai_providers(id) ON DELETE CASCADE,
  source              text NOT NULL,
  currency            text,
  total_usage_amount  numeric(18,4),
  total_usage_pln     numeric(18,4),
  input_tokens        bigint NOT NULL DEFAULT 0,
  output_tokens       bigint NOT NULL DEFAULT 0,
  requests_count      bigint NOT NULL DEFAULT 0,
  credits_used        numeric(18,4),
  raw_usage           jsonb NOT NULL DEFAULT '{}'::jsonb,
  captured_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_ai_provider_usage_snapshots_provider_id ON public.ai_provider_usage_snapshots(provider_id);
CREATE INDEX idx_ai_provider_usage_snapshots_captured_at ON public.ai_provider_usage_snapshots(captured_at DESC);

-- ai_provider_sync_jobs: audit trail for sync operations
CREATE TABLE public.ai_provider_sync_jobs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id   uuid REFERENCES public.ai_providers(id) ON DELETE CASCADE,
  job_type      text NOT NULL,
  status        text NOT NULL DEFAULT 'pending',
  started_at    timestamptz,
  finished_at   timestamptz,
  error_code    text,
  error_message text,
  result        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ai_provider_sync_jobs_job_type_check CHECK (job_type IN (
    'test_connection', 'sync_models', 'sync_pricing', 'sync_limits',
    'sync_usage', 'sync_fx_rates', 'sync_all'
  )),
  CONSTRAINT ai_provider_sync_jobs_status_check CHECK (status IN (
    'pending', 'running', 'success', 'failed', 'partial'
  ))
);

CREATE INDEX idx_ai_provider_sync_jobs_provider_id ON public.ai_provider_sync_jobs(provider_id);
CREATE INDEX idx_ai_provider_sync_jobs_created_at ON public.ai_provider_sync_jobs(created_at DESC);

-- fx_rates: exchange rate snapshots (primarily for PLN conversion)
CREATE TABLE public.fx_rates (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  base_currency   text NOT NULL,
  quote_currency  text NOT NULL DEFAULT 'PLN',
  rate            numeric(18,8) NOT NULL,
  rate_date       date NOT NULL,
  source          text NOT NULL DEFAULT 'NBP',
  raw_payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),

  UNIQUE (base_currency, quote_currency, rate_date, source)
);

CREATE INDEX idx_fx_rates_base_quote_date ON public.fx_rates(base_currency, quote_currency, rate_date DESC);
