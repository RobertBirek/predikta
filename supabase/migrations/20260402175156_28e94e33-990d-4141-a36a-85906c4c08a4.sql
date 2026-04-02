ALTER TABLE public.branding_settings
  ADD COLUMN foreground_color text DEFAULT '#0a0a0a',
  ADD COLUMN border_color text DEFAULT '#e2e8f0',
  ADD COLUMN sidebar_color text DEFAULT '#f8fafc',
  ADD COLUMN dark_primary_color text DEFAULT '#e2e8f0',
  ADD COLUMN dark_secondary_color text DEFAULT '#1e293b',
  ADD COLUMN dark_background_color text DEFAULT '#0a0a0a',
  ADD COLUMN dark_foreground_color text DEFAULT '#f8fafc',
  ADD COLUMN dark_border_color text DEFAULT '#1e293b',
  ADD COLUMN dark_sidebar_color text DEFAULT '#0f172a';