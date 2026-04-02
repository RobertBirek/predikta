ALTER TABLE public.branding_settings
  ADD COLUMN sidebar_foreground_color text DEFAULT '#3f3f46',
  ADD COLUMN sidebar_foreground_hover_color text DEFAULT '#0f172a',
  ADD COLUMN sidebar_foreground_active_color text DEFAULT '#0f172a',
  ADD COLUMN sidebar_muted_foreground_color text DEFAULT '#71717a',
  ADD COLUMN dark_sidebar_foreground_color text DEFAULT '#e4e4e7',
  ADD COLUMN dark_sidebar_foreground_hover_color text DEFAULT '#f8fafc',
  ADD COLUMN dark_sidebar_foreground_active_color text DEFAULT '#f8fafc',
  ADD COLUMN dark_sidebar_muted_foreground_color text DEFAULT '#a1a1aa';