ALTER TABLE public.email_templates
  ADD COLUMN IF NOT EXISTS slug text;

UPDATE public.email_templates
SET slug = code
WHERE slug IS NULL OR slug = '';

ALTER TABLE public.email_templates
  ALTER COLUMN slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS email_templates_slug_key ON public.email_templates (slug);
