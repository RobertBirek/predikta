ALTER TABLE public.branding_themes ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false;

-- Ensure only one default theme at a time via a partial unique index
CREATE UNIQUE INDEX IF NOT EXISTS branding_themes_single_default ON public.branding_themes (is_default) WHERE is_default = true;