-- Phase 12b: AI Models — per-model usage ledger, rollups and ingestion RPC
-- One row per recorded usage event (ingestion from apps, periodic provider sync,
-- or manual entry). Cost is converted to PLN at record time using fx_rates.

CREATE TABLE IF NOT EXISTS public.ai_model_usage (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registered_model_id  uuid REFERENCES public.ai_model_registry(id) ON DELETE SET NULL,
  provider_id          uuid NOT NULL REFERENCES public.ai_providers(id) ON DELETE CASCADE,
  model_id             text NOT NULL,
  category             text,
  input_tokens         bigint NOT NULL DEFAULT 0,
  output_tokens        bigint NOT NULL DEFAULT 0,
  cached_input_tokens  bigint NOT NULL DEFAULT 0,
  requests             bigint NOT NULL DEFAULT 0,
  credits_used         numeric(18,4) NOT NULL DEFAULT 0,
  cost_native          numeric(18,6) NOT NULL DEFAULT 0,
  currency             text,
  fx_rate              numeric(18,8),
  cost_pln             numeric(18,6) NOT NULL DEFAULT 0,
  source               text NOT NULL DEFAULT 'ingestion',
  external_ref         text,
  occurred_at          timestamptz NOT NULL DEFAULT now(),
  created_at           timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ai_model_usage_source_check CHECK (source IN (
    'ingestion', 'provider_sync', 'manual'
  ))
);

CREATE INDEX IF NOT EXISTS idx_ai_model_usage_provider_occurred
  ON public.ai_model_usage(provider_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_model_usage_registered_model
  ON public.ai_model_usage(registered_model_id);
CREATE INDEX IF NOT EXISTS idx_ai_model_usage_category
  ON public.ai_model_usage(category);
-- Idempotency for ingestion / provider sync: a caller-supplied external_ref is
-- unique per source so re-delivered events do not double-count.
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_model_usage_source_external_ref
  ON public.ai_model_usage(source, external_ref)
  WHERE external_ref IS NOT NULL;

COMMENT ON TABLE public.ai_model_usage IS
  'Per-model usage ledger (tokens in/out, requests, credits) with PLN-converted cost; aggregated by ai_model_usage_totals and ai_provider_usage_totals.';

-- ─── Rollup views (security_invoker → inherit base-table RLS) ─────────────────

CREATE OR REPLACE VIEW public.ai_model_usage_totals WITH (security_invoker = on) AS
  SELECT
    provider_id,
    model_id,
    category,
    sum(input_tokens)        AS input_tokens,
    sum(output_tokens)       AS output_tokens,
    sum(cached_input_tokens) AS cached_input_tokens,
    sum(requests)            AS requests,
    sum(credits_used)        AS credits_used,
    sum(cost_native)         AS cost_native,
    sum(cost_pln)            AS cost_pln,
    count(*)                 AS events,
    max(occurred_at)         AS last_used_at
  FROM public.ai_model_usage
  GROUP BY provider_id, model_id, category;

CREATE OR REPLACE VIEW public.ai_provider_usage_totals WITH (security_invoker = on) AS
  SELECT
    provider_id,
    sum(input_tokens)        AS input_tokens,
    sum(output_tokens)       AS output_tokens,
    sum(cached_input_tokens) AS cached_input_tokens,
    sum(requests)            AS requests,
    sum(credits_used)        AS credits_used,
    sum(cost_pln)            AS cost_pln,
    count(*)                 AS events,
    max(occurred_at)         AS last_used_at
  FROM public.ai_model_usage
  GROUP BY provider_id;

-- ─── Ingestion RPC ────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.record_ai_model_usage(
  p_provider_id          uuid,
  p_model_id             text,
  p_category             text DEFAULT NULL,
  p_input_tokens         bigint DEFAULT 0,
  p_output_tokens        bigint DEFAULT 0,
  p_cached_input_tokens  bigint DEFAULT 0,
  p_requests             bigint DEFAULT 1,
  p_credits_used         numeric DEFAULT 0,
  p_cost_native          numeric DEFAULT NULL,
  p_currency             text DEFAULT NULL,
  p_source               text DEFAULT 'ingestion',
  p_external_ref         text DEFAULT NULL,
  p_occurred_at          timestamptz DEFAULT now()
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _registered_id uuid;
  _currency      text;
  _cost_native   numeric(18,6);
  _fx_rate       numeric(18,8);
  _cost_pln      numeric(18,6);
  _in_price      numeric(18,8);
  _out_price     numeric(18,8);
  _cached_price  numeric(18,8);
  _row_id        uuid;
BEGIN
  IF p_provider_id IS NULL OR p_model_id IS NULL THEN
    RAISE EXCEPTION 'provider_id and model_id are required';
  END IF;

  -- Resolve the registry entry (prefer the matching category, else lowest priority).
  SELECT id INTO _registered_id
  FROM public.ai_model_registry
  WHERE provider_id = p_provider_id
    AND source_model_id = p_model_id
    AND (p_category IS NULL OR category = p_category)
  ORDER BY priority ASC
  LIMIT 1;

  -- Currency: explicit override, else the provider default.
  SELECT COALESCE(p_currency, default_currency, 'USD')
    INTO _currency
  FROM public.ai_providers
  WHERE id = p_provider_id;
  _currency := COALESCE(_currency, p_currency, 'USD');

  -- Cost: use explicit cost_native, otherwise derive from token pricing
  -- (token prices are stored per 1,000,000 tokens).
  IF p_cost_native IS NOT NULL THEN
    _cost_native := p_cost_native;
  ELSE
    SELECT price INTO _in_price FROM public.ai_model_pricing
      WHERE provider_id = p_provider_id AND model_id = p_model_id
        AND unit_type = 'input_token' AND valid_to IS NULL
      ORDER BY valid_from DESC LIMIT 1;
    SELECT price INTO _out_price FROM public.ai_model_pricing
      WHERE provider_id = p_provider_id AND model_id = p_model_id
        AND unit_type = 'output_token' AND valid_to IS NULL
      ORDER BY valid_from DESC LIMIT 1;
    SELECT price INTO _cached_price FROM public.ai_model_pricing
      WHERE provider_id = p_provider_id AND model_id = p_model_id
        AND unit_type = 'cached_input_token' AND valid_to IS NULL
      ORDER BY valid_from DESC LIMIT 1;

    _cost_native :=
        (COALESCE(p_input_tokens, 0)::numeric / 1000000) * COALESCE(_in_price, 0)
      + (COALESCE(p_output_tokens, 0)::numeric / 1000000) * COALESCE(_out_price, 0)
      + (COALESCE(p_cached_input_tokens, 0)::numeric / 1000000) * COALESCE(_cached_price, 0);
  END IF;

  -- FX → PLN: 1 for PLN, else latest fx_rate snapshot.
  IF _currency = 'PLN' THEN
    _fx_rate := 1;
  ELSE
    SELECT rate INTO _fx_rate FROM public.fx_rates
      WHERE base_currency = _currency AND quote_currency = 'PLN'
      ORDER BY rate_date DESC LIMIT 1;
  END IF;
  _cost_pln := COALESCE(_cost_native, 0) * COALESCE(_fx_rate, 0);

  INSERT INTO public.ai_model_usage (
    registered_model_id, provider_id, model_id, category,
    input_tokens, output_tokens, cached_input_tokens, requests, credits_used,
    cost_native, currency, fx_rate, cost_pln, source, external_ref, occurred_at
  ) VALUES (
    _registered_id, p_provider_id, p_model_id, p_category,
    COALESCE(p_input_tokens, 0), COALESCE(p_output_tokens, 0),
    COALESCE(p_cached_input_tokens, 0), COALESCE(p_requests, 0), COALESCE(p_credits_used, 0),
    COALESCE(_cost_native, 0), _currency, _fx_rate, COALESCE(_cost_pln, 0),
    p_source, p_external_ref, COALESCE(p_occurred_at, now())
  )
  ON CONFLICT (source, external_ref) WHERE external_ref IS NOT NULL
  DO UPDATE SET
    registered_model_id = EXCLUDED.registered_model_id,
    category            = EXCLUDED.category,
    input_tokens        = EXCLUDED.input_tokens,
    output_tokens       = EXCLUDED.output_tokens,
    cached_input_tokens = EXCLUDED.cached_input_tokens,
    requests            = EXCLUDED.requests,
    credits_used        = EXCLUDED.credits_used,
    cost_native         = EXCLUDED.cost_native,
    currency            = EXCLUDED.currency,
    fx_rate             = EXCLUDED.fx_rate,
    cost_pln            = EXCLUDED.cost_pln,
    occurred_at         = EXCLUDED.occurred_at
  RETURNING id INTO _row_id;

  RETURN _row_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_ai_model_usage(
  uuid, text, text, bigint, bigint, bigint, bigint, numeric, numeric, text, text, text, timestamptz
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_ai_model_usage(
  uuid, text, text, bigint, bigint, bigint, bigint, numeric, numeric, text, text, text, timestamptz
) TO service_role;

-- ─── Fallback resolution RPC (for consuming applications) ─────────────────────

CREATE OR REPLACE FUNCTION public.get_active_models(p_category text)
RETURNS TABLE (
  registered_model_id uuid,
  provider_id         uuid,
  model_id            text,
  display_name        text,
  priority            integer,
  params              jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.id, r.provider_id, r.source_model_id, r.display_name, r.priority, r.params
  FROM public.ai_model_registry r
  JOIN public.ai_providers p ON p.id = r.provider_id
  WHERE r.category = p_category
    AND r.is_enabled = true
    AND p.is_enabled = true
  ORDER BY r.priority ASC, r.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_active_models(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_active_models(text) TO authenticated, service_role;
