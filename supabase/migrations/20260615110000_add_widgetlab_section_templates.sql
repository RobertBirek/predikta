-- Extend ui_component_assets to allow 'section' asset type
ALTER TABLE public.ui_component_assets
  DROP CONSTRAINT IF EXISTS ui_component_assets_source_type_check;

ALTER TABLE public.ui_component_assets
  ADD CONSTRAINT ui_component_assets_source_type_check
  CHECK (source_type IN ('widget', 'theme', 'font', 'icon', 'section'));

-- Add provenance columns to landing_section_templates
ALTER TABLE public.landing_section_templates
  ADD COLUMN IF NOT EXISTS source_widgetlab_asset_id text;

ALTER TABLE public.landing_section_templates
  ADD COLUMN IF NOT EXISTS source_widgetlab_slug text;

-- Allow upsert on re-import
CREATE UNIQUE INDEX IF NOT EXISTS landing_section_templates_source_widgetlab_asset_id_idx
  ON public.landing_section_templates (source_widgetlab_asset_id);
