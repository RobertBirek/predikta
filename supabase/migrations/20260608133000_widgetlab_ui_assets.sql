CREATE TABLE IF NOT EXISTS public.ui_component_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL DEFAULT 'widgetlab',
  source_type text NOT NULL CHECK (source_type IN ('widget', 'theme', 'font', 'icon')),
  source_id text NOT NULL,
  source_slug text NOT NULL,
  source_updated_at timestamptz,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text,
  category text,
  tags text[] NOT NULL DEFAULT '{}',
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  imported_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, source_type, source_id)
);

CREATE INDEX IF NOT EXISTS ui_component_assets_source_type_idx
  ON public.ui_component_assets (source, source_type, imported_at DESC);

CREATE INDEX IF NOT EXISTS ui_component_assets_source_slug_idx
  ON public.ui_component_assets (source, source_type, source_slug);

ALTER TABLE public.ui_component_assets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage ui component assets"
  ON public.ui_component_assets FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'super_admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'super_admin')
    )
  );

CREATE OR REPLACE FUNCTION public.update_ui_component_assets_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS update_ui_component_assets_updated_at ON public.ui_component_assets;
CREATE TRIGGER update_ui_component_assets_updated_at
  BEFORE UPDATE ON public.ui_component_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.update_ui_component_assets_updated_at();
