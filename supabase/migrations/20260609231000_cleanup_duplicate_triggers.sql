-- Cleanup legacy duplicate triggers left by overlapping migrations.
-- Keep canonical trigger names introduced in later migration set.

-- app_settings
DROP TRIGGER IF EXISTS trg_log_settings_change ON public.app_settings;
DROP TRIGGER IF EXISTS update_app_settings_updated_at ON public.app_settings;

-- webhook normalization/audit
DROP TRIGGER IF EXISTS trg_audit_webhook_change ON public.webhooks;
DROP TRIGGER IF EXISTS trg_normalize_webhook_secret_ref ON public.webhooks;

-- settings updated_at duplicates
DROP TRIGGER IF EXISTS update_smtp_settings_updated_at ON public.smtp_settings;
DROP TRIGGER IF EXISTS update_branding_updated_at ON public.branding_settings;
DROP TRIGGER IF EXISTS update_auth_providers_updated_at ON public.auth_providers;
DROP TRIGGER IF EXISTS update_registration_settings_updated_at ON public.registration_settings;
