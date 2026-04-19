-- ==========================================
-- setting_history (DOMAIN_MODEL.md / DB_SCHEMA backlog)
-- ==========================================
CREATE TABLE public.setting_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_domain text NOT NULL DEFAULT 'app_settings',
  setting_key text NOT NULL,
  old_value jsonb,
  new_value jsonb,
  changed_by uuid,
  source text NOT NULL DEFAULT 'update',
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX setting_history_key_idx ON public.setting_history (setting_key);
CREATE INDEX setting_history_changed_at_idx ON public.setting_history (changed_at DESC);
CREATE INDEX setting_history_changed_by_idx ON public.setting_history (changed_by);

ALTER TABLE public.setting_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read setting history"
  ON public.setting_history
  FOR SELECT
  TO authenticated
  USING (is_admin(auth.uid()));

-- Brak policy INSERT/UPDATE/DELETE dla authenticated.
-- Zapisy odbywają się wyłącznie z poziomu trigger function (SECURITY DEFINER)
-- lub service_role.

-- ==========================================
-- webhook_events (katalog typów zdarzeń)
-- ==========================================
CREATE TABLE public.webhook_events (
  code text PRIMARY KEY,
  name text NOT NULL,
  description text DEFAULT '',
  payload_schema_json jsonb DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX webhook_events_is_active_idx ON public.webhook_events (is_active);

ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read webhook events"
  ON public.webhook_events
  FOR SELECT
  TO authenticated
  USING (is_admin(auth.uid()));

CREATE POLICY "Super admins can manage webhook events"
  ON public.webhook_events
  FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

CREATE TRIGGER trg_webhook_events_updated_at
  BEFORE UPDATE ON public.webhook_events
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ==========================================
-- Seed: startowy katalog event codes
-- ==========================================
INSERT INTO public.webhook_events (code, name, description) VALUES
  ('user.created',                  'Utworzenie użytkownika',          'Wysyłane gdy nowy użytkownik został utworzony.'),
  ('user.updated',                  'Aktualizacja użytkownika',        'Wysyłane przy zmianie danych profilu użytkownika.'),
  ('user.status_changed',           'Zmiana statusu użytkownika',      'Wysyłane przy zmianie statusu konta (active/suspended/inactive/deleted).'),
  ('user.deleted',                  'Usunięcie użytkownika',           'Wysyłane przy soft-delete użytkownika.'),
  ('role.permissions_updated',      'Zmiana uprawnień roli',           'Wysyłane przy modyfikacji macierzy uprawnień roli.'),
  ('group.created',                 'Utworzenie grupy',                'Wysyłane przy utworzeniu nowej grupy.'),
  ('group.updated',                 'Aktualizacja grupy',              'Wysyłane przy zmianie metadanych grupy.'),
  ('branding.updated',              'Aktualizacja brandingu',          'Wysyłane przy zapisie ustawień brandingu.'),
  ('settings.smtp_updated',         'Aktualizacja SMTP',               'Wysyłane przy zmianie konfiguracji SMTP.'),
  ('settings.auth_provider_updated','Zmiana auth providera',           'Wysyłane przy włączeniu/wyłączeniu lub konfiguracji providera logowania.'),
  ('settings.registration_updated', 'Zmiana ustawień rejestracji',     'Wysyłane przy zmianie reguł rejestracji.'),
  ('settings.maintenance_toggled',  'Przełączenie trybu konserwacji',  'Wysyłane przy włączeniu lub wyłączeniu maintenance mode.'),
  ('webhook.test_dispatched',       'Test webhooka',                   'Wysyłane przy ręcznym teście webhooka z poziomu UI.');