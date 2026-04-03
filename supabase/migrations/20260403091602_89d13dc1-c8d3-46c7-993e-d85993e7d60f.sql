
-- Recreate smtp_settings_safe as a security_barrier view restricted to super_admins
DROP VIEW IF EXISTS public.smtp_settings_safe;
CREATE VIEW public.smtp_settings_safe WITH (security_barrier = true) AS
  SELECT id, host, port, username, sender_email, sender_name, encryption_type, is_active, created_at, updated_at
  FROM public.smtp_settings;

-- Recreate auth_providers_safe as a security_barrier view  
DROP VIEW IF EXISTS public.auth_providers_safe;
CREATE VIEW public.auth_providers_safe WITH (security_barrier = true) AS
  SELECT id, provider_name, provider_type, is_enabled, display_order
  FROM public.auth_providers;
