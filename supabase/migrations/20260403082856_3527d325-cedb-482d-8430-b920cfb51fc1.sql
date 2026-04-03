
-- Store SMTP password in Vault instead of plaintext column
-- First, migrate any existing password to vault
DO $$
DECLARE
  _pwd text;
BEGIN
  SELECT password INTO _pwd FROM public.smtp_settings LIMIT 1;
  IF _pwd IS NOT NULL AND _pwd != '' THEN
    PERFORM vault.create_secret(_pwd, 'smtp_password', 'SMTP server password');
  END IF;
END $$;

-- Drop the password column from smtp_settings
ALTER TABLE public.smtp_settings DROP COLUMN IF EXISTS password;

-- Recreate the update_smtp_settings RPC to use vault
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
SET search_path = public
AS $$
BEGIN
  -- Check caller is super_admin
  IF NOT has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  -- Update non-sensitive fields
  UPDATE public.smtp_settings
  SET host = _host,
      port = _port,
      username = _username,
      encryption_type = _encryption_type,
      sender_name = _sender_name,
      sender_email = _sender_email,
      is_active = _is_active,
      updated_at = now()
  WHERE id = _id;

  -- Update password in vault only if a real password was provided (not the placeholder)
  IF _password IS NOT NULL AND _password != '' AND _password != '••••••••' THEN
    -- Try to update existing secret, or create new one
    IF EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'smtp_password') THEN
      UPDATE vault.secrets SET secret = _password WHERE name = 'smtp_password';
    ELSE
      PERFORM vault.create_secret(_password, 'smtp_password', 'SMTP server password');
    END IF;
  END IF;
END;
$$;
