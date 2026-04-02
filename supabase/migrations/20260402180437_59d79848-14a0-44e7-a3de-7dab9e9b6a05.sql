ALTER TABLE public.branding_settings
  ADD COLUMN sidebar_hover_color text DEFAULT '#f1f5f9',
  ADD COLUMN sidebar_active_color text DEFAULT '#e2e8f0',
  ADD COLUMN dark_sidebar_hover_color text DEFAULT '#1e293b',
  ADD COLUMN dark_sidebar_active_color text DEFAULT '#334155';