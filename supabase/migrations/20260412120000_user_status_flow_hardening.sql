-- User status flow hardening: invited status support and users.status.update permission

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_account_status_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_account_status_check
  CHECK (account_status IN ('active', 'inactive', 'suspended', 'invited'));

INSERT INTO public.permissions (code, name, description, category)
VALUES (
  'users.status.update',
  'Zmiana statusu uzytkownika',
  'Pozwala na backendowa zmiane statusu konta uzytkownika',
  'users'
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, p.id
FROM public.permissions p
WHERE p.code = 'users.status.update'
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'admin'::public.app_role, p.id
FROM public.permissions p
WHERE p.code = 'users.status.update'
ON CONFLICT (role, permission_id) DO NOTHING;
