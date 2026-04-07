
-- Permissions table
CREATE TABLE public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text DEFAULT '',
  category text NOT NULL DEFAULT 'general',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read permissions" ON public.permissions
  FOR SELECT TO authenticated
  USING (is_admin(auth.uid()));

CREATE POLICY "Super admins can manage permissions" ON public.permissions
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'));

-- Role-permission mapping
CREATE TABLE public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role app_role NOT NULL,
  permission_id uuid NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(role, permission_id)
);

ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read role_permissions" ON public.role_permissions
  FOR SELECT TO authenticated
  USING (is_admin(auth.uid()));

CREATE POLICY "Super admins can manage role_permissions" ON public.role_permissions
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'));

-- Security definer function to check permissions
CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role = ur.role
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = _user_id
      AND p.code = _permission
  )
$$;

-- Seed default permissions
INSERT INTO public.permissions (code, name, description, category) VALUES
  ('users.view', 'Przeglądanie użytkowników', 'Dostęp do listy użytkowników', 'users'),
  ('users.create', 'Tworzenie użytkowników', 'Możliwość tworzenia nowych kont', 'users'),
  ('users.edit', 'Edycja użytkowników', 'Zmiana danych i statusu użytkowników', 'users'),
  ('users.delete', 'Usuwanie użytkowników', 'Soft delete kont użytkowników', 'users'),
  ('users.roles', 'Zarządzanie rolami', 'Zmiana ról użytkowników', 'users'),
  ('groups.view', 'Przeglądanie grup', 'Dostęp do listy grup', 'groups'),
  ('groups.manage', 'Zarządzanie grupami', 'Tworzenie, edycja i usuwanie grup', 'groups'),
  ('audit.view', 'Przeglądanie logów', 'Dostęp do dziennika audytu', 'audit'),
  ('settings.branding', 'Ustawienia brandingu', 'Zarządzanie wyglądem aplikacji', 'settings'),
  ('settings.smtp', 'Ustawienia SMTP', 'Konfiguracja serwera email', 'settings'),
  ('settings.auth', 'Ustawienia autoryzacji', 'Konfiguracja metod logowania', 'settings'),
  ('settings.maintenance', 'Tryb konserwacji', 'Włączanie/wyłączanie trybu konserwacji', 'settings'),
  ('settings.company', 'Ustawienia firmy', 'Dane firmowe i rejestracja', 'settings');

-- Assign all permissions to super_admin
INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin', id FROM public.permissions;

-- Assign user-management permissions to admin
INSERT INTO public.role_permissions (role, permission_id)
SELECT 'admin', id FROM public.permissions
WHERE code IN ('users.view', 'users.create', 'users.edit', 'users.delete', 'users.roles', 'groups.view', 'groups.manage', 'audit.view', 'settings.branding');
