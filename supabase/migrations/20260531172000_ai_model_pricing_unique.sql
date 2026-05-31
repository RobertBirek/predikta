-- Add unique constraint to ai_model_pricing so upsert on (provider_id, model_id, unit_type)
-- works correctly. Price rows are one-per-unit-type per model per provider.

ALTER TABLE public.ai_model_pricing
  ADD CONSTRAINT ai_model_pricing_unique_row
  UNIQUE (provider_id, model_id, unit_type);
