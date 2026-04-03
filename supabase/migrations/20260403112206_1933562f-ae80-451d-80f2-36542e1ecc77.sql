
ALTER TABLE public.branding_settings
  ADD COLUMN IF NOT EXISTS destructive_color text DEFAULT '#ef4444',
  ADD COLUMN IF NOT EXISTS dark_destructive_color text DEFAULT '#7f1d1d',
  ADD COLUMN IF NOT EXISTS muted_color text DEFAULT '#f1f5f9',
  ADD COLUMN IF NOT EXISTS dark_muted_color text DEFAULT '#1e293b',
  ADD COLUMN IF NOT EXISTS chart_1_color text DEFAULT '#2563eb',
  ADD COLUMN IF NOT EXISTS chart_2_color text DEFAULT '#16a34a',
  ADD COLUMN IF NOT EXISTS chart_3_color text DEFAULT '#eab308',
  ADD COLUMN IF NOT EXISTS chart_4_color text DEFAULT '#ec4899',
  ADD COLUMN IF NOT EXISTS chart_5_color text DEFAULT '#8b5cf6',
  ADD COLUMN IF NOT EXISTS dark_chart_1_color text DEFAULT '#3b82f6',
  ADD COLUMN IF NOT EXISTS dark_chart_2_color text DEFAULT '#22c55e',
  ADD COLUMN IF NOT EXISTS dark_chart_3_color text DEFAULT '#facc15',
  ADD COLUMN IF NOT EXISTS dark_chart_4_color text DEFAULT '#f472b6',
  ADD COLUMN IF NOT EXISTS dark_chart_5_color text DEFAULT '#a78bfa';
