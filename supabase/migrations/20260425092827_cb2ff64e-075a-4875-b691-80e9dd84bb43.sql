ALTER TABLE public.branding_themes
  ADD COLUMN IF NOT EXISTS typography_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS spacing_json    jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS overrides_json  jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS source          text,
  ADD COLUMN IF NOT EXISTS source_meta     jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.branding_themes.typography_json IS 'Font families/sizes/weights/line heights (WidgetLab tokens.typography subset, normalized)';
COMMENT ON COLUMN public.branding_themes.spacing_json IS 'Spacing scale (WidgetLab tokens.spacing subset)';
COMMENT ON COLUMN public.branding_themes.overrides_json IS 'Per-component overrides (whitelist) — borderRadius/boxShadow/padding/fontSize';
COMMENT ON COLUMN public.branding_themes.source IS 'Source of theme: widgetlab | manual | seed';
COMMENT ON COLUMN public.branding_themes.source_meta IS 'Metadata: original_slug, schema_version, target_mode, imported_at';