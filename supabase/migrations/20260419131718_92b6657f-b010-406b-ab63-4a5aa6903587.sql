CREATE INDEX IF NOT EXISTS idx_setting_history_domain_key_changed_at
  ON public.setting_history (setting_domain, setting_key, changed_at DESC);