-- Phase 12b: auto-categorize discovered provider models
-- Adds a `categories` array (chat/embedding/image/…) populated heuristically during
-- sync_models, so the "Dodaj model" form can show only models suited to a section.

ALTER TABLE public.ai_provider_models
  ADD COLUMN IF NOT EXISTS categories jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.ai_provider_models.categories IS
  'Heuristic functional sections this model fits (chat, embedding, search, rerank, voice_tts, voice_stt, image, vision); set during sync_models.';
