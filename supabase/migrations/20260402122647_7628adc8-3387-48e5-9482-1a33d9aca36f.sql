
DROP VIEW IF EXISTS smtp_settings_safe;
CREATE VIEW smtp_settings_safe WITH (security_invoker = on) AS
  SELECT id, host, port, username, sender_email, sender_name, encryption_type, is_active, created_at, updated_at
  FROM smtp_settings;

DROP VIEW IF EXISTS auth_providers_safe;
CREATE VIEW auth_providers_safe WITH (security_invoker = on) AS
  SELECT id, provider_name, provider_type, is_enabled, display_order
  FROM auth_providers;
