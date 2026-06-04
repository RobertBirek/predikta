-- Phase 12b: AI Models — admin-curated model registry
-- Assigns concrete provider models to functional sections (categories) with a
-- manual fallback order (priority). One model can be registered into multiple
-- categories. Within a category the first enabled row (lowest priority) is the
-- primary; the rest are ordered fallbacks.

CREATE TABLE public.ai_model_registry (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category        text NOT NULL,
  provider_id     uuid NOT NULL REFERENCES public.ai_providers(id) ON DELETE CASCADE,
  source_model_id text NOT NULL,
  display_name    text NOT NULL DEFAULT '',
  is_enabled      boolean NOT NULL DEFAULT true,
  priority        integer NOT NULL DEFAULT 100,
  params          jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes           text,
  created_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ai_model_registry_category_check CHECK (category IN (
    'chat', 'embedding', 'search', 'rerank',
    'voice_tts', 'voice_stt', 'image', 'vision'
  )),
  -- Keep registry rows consistent with the discovered model catalog. Relies on
  -- the UNIQUE (provider_id, model_id) constraint on ai_provider_models.
  CONSTRAINT ai_model_registry_model_fk
    FOREIGN KEY (provider_id, source_model_id)
    REFERENCES public.ai_provider_models(provider_id, model_id) ON DELETE CASCADE,
  -- A given provider model can only be registered once per category.
  UNIQUE (category, provider_id, source_model_id)
);

CREATE INDEX idx_ai_model_registry_category_priority
  ON public.ai_model_registry(category, priority);
CREATE INDEX idx_ai_model_registry_provider_id
  ON public.ai_model_registry(provider_id);

CREATE TRIGGER update_ai_model_registry_updated_at
  BEFORE UPDATE ON public.ai_model_registry
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

COMMENT ON TABLE public.ai_model_registry IS
  'Admin-curated assignment of provider models to functional sections with manual fallback ordering (priority asc; first enabled = primary).';
