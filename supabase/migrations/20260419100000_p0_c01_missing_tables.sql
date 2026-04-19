-- P0 C-01: Missing tables required by DB operations and webhook catalog

CREATE TABLE IF NOT EXISTS public.webhook_events (
  code text PRIMARY KEY,
  name text NOT NULL,
  description text,
  payload_schema_json jsonb,
  is_active boolean NOT NULL DEFAULT true
);

ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read webhook events" ON public.webhook_events;
CREATE POLICY "Authenticated can read webhook events"
  ON public.webhook_events
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Super admins manage webhook events" ON public.webhook_events;
CREATE POLICY "Super admins manage webhook events"
  ON public.webhook_events
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::public.app_role));

INSERT INTO public.webhook_events (code, name, description, payload_schema_json, is_active)
VALUES
  ('user.created', 'User created', 'Utworzenie konta u¿ytkownika.', null, true),
  ('user.updated', 'User updated', 'Aktualizacja danych u¿ytkownika.', null, true),
  ('user.status_changed', 'User status changed', 'Zmiana statusu konta u¿ytkownika.', null, true),
  ('user.deleted', 'User deleted', 'Usuniêcie (logical delete) u¿ytkownika.', null, true),
  ('role.permissions_updated', 'Role permissions updated', 'Zmiana uprawnieñ roli.', null, true),
  ('group.created', 'Group created', 'Utworzenie grupy.', null, true),
  ('group.updated', 'Group updated', 'Aktualizacja grupy.', null, true),
  ('branding.updated', 'Branding updated', 'Aktualizacja brandingu.', null, true),
  ('settings.smtp_updated', 'SMTP settings updated', 'Zmiana konfiguracji SMTP.', null, true),
  ('settings.auth_provider_updated', 'Auth provider updated', 'Zmiana konfiguracji metod logowania.', null, true),
  ('settings.registration_updated', 'Registration settings updated', 'Zmiana ustawieñ rejestracji.', null, true),
  ('settings.maintenance_toggled', 'Maintenance toggled', 'Zmiana trybu konserwacji.', null, true),
  ('webhook.test_dispatched', 'Webhook test dispatched', 'Rêczne wys³anie webhooka testowego.', null, true),
  -- Legacy aliases kept active for backward compatibility of existing calls.
  ('settings.updated', 'Settings updated (legacy)', 'Legacy alias dla zmian ustawieñ.', null, true),
  ('maintenance.toggled', 'Maintenance toggled (legacy)', 'Legacy alias dla maintenance mode.', null, true),
  ('user.role_changed', 'User role changed (legacy)', 'Legacy alias dla zmian ról u¿ytkownika.', null, true),
  ('group.deleted', 'Group deleted (legacy)', 'Legacy alias dla usuniêcia grupy.', null, true),
  ('group.member_added', 'Group member added (legacy)', 'Legacy alias dla przypisania do grupy.', null, true),
  ('group.member_removed', 'Group member removed (legacy)', 'Legacy alias dla usuniêcia z grupy.', null, true)
ON CONFLICT (code) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  payload_schema_json = EXCLUDED.payload_schema_json,
  is_active = EXCLUDED.is_active;


CREATE TABLE IF NOT EXISTS public.migration_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_profile_ref text,
  target_profile_ref text,
  source_kind text CHECK (source_kind IN ('supabase', 'postgres', 'current')),
  target_kind text CHECK (target_kind IN ('supabase', 'postgres', 'current')),
  freeze_writes boolean NOT NULL DEFAULT false,
  includes_storage boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  preflight_result_json jsonb,
  cutover_result_json jsonb,
  requested_by uuid REFERENCES public.profiles(id),
  requested_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_migration_jobs_requested_at_desc
  ON public.migration_jobs (requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_migration_jobs_status
  ON public.migration_jobs (status);

ALTER TABLE public.migration_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admins can read migration jobs" ON public.migration_jobs;
CREATE POLICY "Super admins can read migration jobs"
  ON public.migration_jobs
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::public.app_role));

DROP POLICY IF EXISTS "Super admins can manage migration jobs" ON public.migration_jobs;
CREATE POLICY "Super admins can manage migration jobs"
  ON public.migration_jobs
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::public.app_role));


CREATE TABLE IF NOT EXISTS public.connection_profiles_meta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('supabase', 'postgres')),
  supabase_url text,
  project_ref text,
  db_host text,
  db_name text,
  is_active boolean NOT NULL DEFAULT false,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.connection_profiles_meta IS
  'Only non-secret metadata. Secrets must stay outside DB (env/vault/runtime config).';

ALTER TABLE public.connection_profiles_meta ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admins can read connection profiles meta" ON public.connection_profiles_meta;
CREATE POLICY "Super admins can read connection profiles meta"
  ON public.connection_profiles_meta
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::public.app_role));

DROP POLICY IF EXISTS "Super admins can manage connection profiles meta" ON public.connection_profiles_meta;
CREATE POLICY "Super admins can manage connection profiles meta"
  ON public.connection_profiles_meta
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::public.app_role));

DROP TRIGGER IF EXISTS update_connection_profiles_meta_updated_at ON public.connection_profiles_meta;
CREATE TRIGGER update_connection_profiles_meta_updated_at
  BEFORE UPDATE ON public.connection_profiles_meta
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();