
-- Auth providers table
CREATE TABLE public.auth_providers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  provider_name TEXT NOT NULL UNIQUE,
  provider_type TEXT NOT NULL CHECK (provider_type IN ('email', 'oauth', 'phone')),
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  config JSONB NOT NULL DEFAULT '{}',
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- SMTP settings table
CREATE TABLE public.smtp_settings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  host TEXT DEFAULT '',
  port INTEGER DEFAULT 587,
  username TEXT DEFAULT '',
  password TEXT DEFAULT '',
  encryption_type TEXT DEFAULT 'tls' CHECK (encryption_type IN ('none', 'ssl', 'tls')),
  sender_name TEXT DEFAULT '',
  sender_email TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Email templates table
CREATE TABLE public.email_templates (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  html_body TEXT NOT NULL DEFAULT '',
  plain_text_body TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Registration settings table
CREATE TABLE public.registration_settings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  allow_self_signup BOOLEAN NOT NULL DEFAULT true,
  allow_admin_creation BOOLEAN NOT NULL DEFAULT true,
  allow_email_invitation BOOLEAN NOT NULL DEFAULT true,
  default_role app_role NOT NULL DEFAULT 'user',
  require_email_verification BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Add custom_css to branding_settings
ALTER TABLE public.branding_settings ADD COLUMN IF NOT EXISTS custom_css TEXT DEFAULT '';

-- Enable RLS
ALTER TABLE public.auth_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.smtp_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_settings ENABLE ROW LEVEL SECURITY;

-- Auth providers RLS
CREATE POLICY "Anyone can read auth providers"
  ON public.auth_providers FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Super admins can manage auth providers"
  ON public.auth_providers FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- SMTP settings RLS
CREATE POLICY "Admins can read smtp settings"
  ON public.smtp_settings FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE POLICY "Super admins can manage smtp settings"
  ON public.smtp_settings FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- Email templates RLS
CREATE POLICY "Anyone can read email templates"
  ON public.email_templates FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Super admins can manage email templates"
  ON public.email_templates FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- Registration settings RLS
CREATE POLICY "Anyone can read registration settings"
  ON public.registration_settings FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Super admins can manage registration settings"
  ON public.registration_settings FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- Updated_at triggers for new tables
CREATE TRIGGER update_auth_providers_updated_at
  BEFORE UPDATE ON public.auth_providers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_smtp_settings_updated_at
  BEFORE UPDATE ON public.smtp_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_email_templates_updated_at
  BEFORE UPDATE ON public.email_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_registration_settings_updated_at
  BEFORE UPDATE ON public.registration_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Improve existing RLS: separate super_admin-only global settings management
-- Drop and recreate branding policies with super_admin requirement for write
DROP POLICY IF EXISTS "Admins can manage branding" ON public.branding_settings;
CREATE POLICY "Super admins can manage branding"
  ON public.branding_settings FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- Allow unauthenticated read for branding (for login page theming)
DROP POLICY IF EXISTS "Anyone can read branding" ON public.branding_settings;
CREATE POLICY "Anyone can read branding"
  ON public.branding_settings FOR SELECT
  USING (true);

-- Drop and recreate app_settings policies with super_admin
DROP POLICY IF EXISTS "Admins can manage app settings" ON public.app_settings;
CREATE POLICY "Super admins can manage app settings"
  ON public.app_settings FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Anyone can read app settings" ON public.app_settings;
CREATE POLICY "Anyone can read app settings"
  ON public.app_settings FOR SELECT
  USING (true);

-- Edge function for admin user management
-- Create function to check if user account is active (for login validation)
CREATE OR REPLACE FUNCTION public.check_user_active(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE user_id = _user_id
      AND account_status = 'active'
      AND deleted_at IS NULL
  )
$$;

-- Seed default auth providers
INSERT INTO public.auth_providers (provider_name, provider_type, is_enabled, display_order, config)
VALUES 
  ('email', 'email', true, 1, '{"label": "Email i hasło"}'),
  ('google', 'oauth', false, 2, '{"label": "Google", "client_id": "", "client_secret": ""}')
ON CONFLICT (provider_name) DO NOTHING;

-- Seed default email templates
INSERT INTO public.email_templates (code, name, subject, html_body, plain_text_body, is_active)
VALUES
  ('welcome', 'Powitanie', 'Witamy w aplikacji!', '<h1>Witamy!</h1><p>Twoje konto zostało utworzone. Zaloguj się aby rozpocząć.</p>', 'Witamy! Twoje konto zostało utworzone.', true),
  ('password_reset', 'Reset hasła', 'Reset hasła', '<h1>Reset hasła</h1><p>Kliknij poniższy link aby zresetować hasło:</p><p><a href="{{reset_link}}">Resetuj hasło</a></p>', 'Kliknij link aby zresetować hasło: {{reset_link}}', true),
  ('invitation', 'Zaproszenie', 'Zaproszenie do aplikacji', '<h1>Zostałeś zaproszony!</h1><p>Kliknij poniższy link aby dołączyć:</p><p><a href="{{invite_link}}">Dołącz</a></p>', 'Zostałeś zaproszony! Kliknij link: {{invite_link}}', true),
  ('account_activated', 'Aktywacja konta', 'Twoje konto zostało aktywowane', '<h1>Konto aktywne</h1><p>Twoje konto zostało aktywowane. Możesz się teraz zalogować.</p>', 'Twoje konto zostało aktywowane.', true),
  ('account_deactivated', 'Dezaktywacja konta', 'Twoje konto zostało dezaktywowane', '<h1>Konto dezaktywowane</h1><p>Twoje konto zostało dezaktywowane. Skontaktuj się z administratorem.</p>', 'Twoje konto zostało dezaktywowane.', true)
ON CONFLICT (code) DO NOTHING;

-- Seed default registration settings
INSERT INTO public.registration_settings (allow_self_signup, allow_admin_creation, allow_email_invitation, default_role)
VALUES (true, true, true, 'user');

-- Seed default SMTP settings (empty/inactive)
INSERT INTO public.smtp_settings (host, port, sender_name, sender_email, is_active)
VALUES ('', 587, '', '', false);
