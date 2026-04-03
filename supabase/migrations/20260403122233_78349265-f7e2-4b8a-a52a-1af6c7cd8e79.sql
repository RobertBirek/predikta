
CREATE TABLE public.branding_themes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text DEFAULT '',
  color_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  border_radius text DEFAULT '0.5rem',
  box_shadow text DEFAULT 'none',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.branding_themes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage branding themes"
  ON public.branding_themes FOR ALL
  TO authenticated
  USING (is_admin(auth.uid()));

CREATE POLICY "Anyone can read branding themes"
  ON public.branding_themes FOR SELECT
  TO authenticated
  USING (true);
