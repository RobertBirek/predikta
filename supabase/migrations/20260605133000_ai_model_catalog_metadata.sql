-- AI model catalog metadata and pricing management permission

ALTER TABLE public.ai_provider_models
  ADD COLUMN IF NOT EXISTS input_modalities jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS output_modalities jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS speed_tier text,
  ADD COLUMN IF NOT EXISTS knowledge_cutoff date,
  ADD COLUMN IF NOT EXISTS reasoning_supported boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reasoning_token_support boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cache_supported boolean NOT NULL DEFAULT false;

UPDATE public.ai_provider_models
SET
  input_modalities = CASE
    WHEN input_modalities = '[]'::jsonb THEN modalities
    ELSE input_modalities
  END,
  output_modalities = CASE
    WHEN output_modalities = '[]'::jsonb THEN modalities
    ELSE output_modalities
  END;

INSERT INTO public.permissions (code, name, description, category) VALUES
  ('ai.pricing.manage', 'Zarządzanie cennikami AI', 'Edycja cen modeli AI w katalogu providera', 'ai')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin', id
FROM public.permissions
WHERE code = 'ai.pricing.manage'
ON CONFLICT DO NOTHING;
