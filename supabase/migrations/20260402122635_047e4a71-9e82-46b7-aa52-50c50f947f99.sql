
-- 1. Fix smtp_settings: restrict SELECT to super_admin only
DROP POLICY IF EXISTS "Admins can read smtp settings" ON smtp_settings;
CREATE POLICY "Super admins can read smtp settings" ON smtp_settings
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role));

-- 2. Create a safe view for SMTP settings (no password)
CREATE OR REPLACE VIEW smtp_settings_safe AS
  SELECT id, host, port, username, sender_email, sender_name, encryption_type, is_active, created_at, updated_at
  FROM smtp_settings;

-- 3. Create an RPC to save SMTP settings including password (super_admin only, server-side)
CREATE OR REPLACE FUNCTION public.update_smtp_settings(
  _id uuid,
  _host text,
  _port integer,
  _username text,
  _password text,
  _encryption_type text,
  _sender_name text,
  _sender_email text,
  _is_active boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;
  
  UPDATE smtp_settings SET
    host = _host,
    port = _port,
    username = _username,
    password = CASE WHEN _password = '••••••••' THEN password ELSE _password END,
    encryption_type = _encryption_type,
    sender_name = _sender_name,
    sender_email = _sender_email,
    is_active = _is_active,
    updated_at = now()
  WHERE id = _id;
END;
$$;

-- 4. Fix auth_providers: restrict SELECT to super_admin only
DROP POLICY IF EXISTS "Anyone can read auth providers" ON auth_providers;
CREATE POLICY "Super admins can read auth providers" ON auth_providers
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role));

-- 5. Create a safe view for auth providers (no config column)
CREATE OR REPLACE VIEW auth_providers_safe AS
  SELECT id, provider_name, provider_type, is_enabled, display_order
  FROM auth_providers;

-- 6. Fix app_settings: restrict to authenticated users only
DROP POLICY IF EXISTS "Anyone can read app settings" ON app_settings;
CREATE POLICY "Authenticated users can read app settings" ON app_settings
  FOR SELECT TO authenticated
  USING (true);
