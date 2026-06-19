-- Platform starter foundations: modules, feature flags, workspace placeholders and dev demo seeds

CREATE TABLE IF NOT EXISTS public.system_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  name text NOT NULL,
  description text,
  nav_section text NOT NULL CHECK (nav_section IN ('user', 'admin')),
  route_path text,
  is_enabled boolean NOT NULL DEFAULT true,
  is_core boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.feature_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  name text NOT NULL,
  description text,
  is_enabled boolean NOT NULL DEFAULT false,
  rollout_percentage integer NOT NULL DEFAULT 0 CHECK (rollout_percentage >= 0 AND rollout_percentage <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workspace_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);

ALTER TABLE public.system_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read system modules" ON public.system_modules;
CREATE POLICY "Authenticated can read system modules"
  ON public.system_modules FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage system modules" ON public.system_modules;
CREATE POLICY "Admins manage system modules"
  ON public.system_modules FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "Authenticated can read feature flags" ON public.feature_flags;
CREATE POLICY "Authenticated can read feature flags"
  ON public.feature_flags FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage feature flags" ON public.feature_flags;
CREATE POLICY "Admins manage feature flags"
  ON public.feature_flags FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "Authenticated can read workspaces" ON public.workspaces;
CREATE POLICY "Authenticated can read workspaces"
  ON public.workspaces FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage workspaces" ON public.workspaces;
CREATE POLICY "Admins manage workspaces"
  ON public.workspaces FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "Authenticated can read workspace memberships" ON public.workspace_memberships;
CREATE POLICY "Authenticated can read workspace memberships"
  ON public.workspace_memberships FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage workspace memberships" ON public.workspace_memberships;
CREATE POLICY "Admins manage workspace memberships"
  ON public.workspace_memberships FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'super_admin'::app_role));

INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('dashboard', 'Dashboard użytkownika', 'Podstawowy dashboard użytkownika', 'user', '/dashboard', true, true, 10),
  ('admin_dashboard', 'Dashboard administracyjny', 'Główny dashboard administratora', 'admin', '/admin', true, true, 10),
  ('modules_admin', 'Moduły systemowe', 'Konfiguracja widoczności modułów nawigacji', 'admin', '/admin/modules', true, true, 20)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  updated_at = now();

INSERT INTO public.feature_flags (key, name, description, is_enabled, rollout_percentage)
VALUES
  ('workspace_switcher', 'Workspace switcher', 'Placeholder pod przełączanie kontekstu workspace', false, 0),
  ('advanced_admin_metrics', 'Advanced admin metrics', 'Rozszerzone metryki systemowe dla panelu admina', true, 100)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_enabled = EXCLUDED.is_enabled,
  rollout_percentage = EXCLUDED.rollout_percentage,
  updated_at = now();

INSERT INTO public.workspaces (slug, name, status, metadata)
VALUES
  ('default', 'Default Workspace', 'active', '{"type":"single_tenant_placeholder"}'::jsonb)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  status = EXCLUDED.status,
  metadata = EXCLUDED.metadata,
  updated_at = now();

INSERT INTO public.app_settings (key, value, description)
VALUES
  ('platform.workspace_mode', '"single_tenant"'::jsonb, 'Tryb pracy platformy (placeholder pod multi-tenant)'),
  ('platform.feature_flags_enabled', 'true'::jsonb, 'Globalny przełącznik pod feature flags'),
  ('platform.demo_seed_version', '"2026-04-11"'::jsonb, 'Wersja danych demo dla developmentu')
ON CONFLICT (key) DO UPDATE SET
  value = EXCLUDED.value,
  description = EXCLUDED.description,
  updated_at = now();

INSERT INTO public.groups (name, slug, description)
VALUES
  ('Support L1', 'support-l1', 'Zespół wsparcia pierwszej linii (demo)'),
  ('Finance Ops', 'finance-ops', 'Zespół operacji finansowych (demo)')
ON CONFLICT DO NOTHING;
