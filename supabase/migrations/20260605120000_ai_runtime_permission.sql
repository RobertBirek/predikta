-- AI runtime invocation permission.
-- Grants are intentionally conservative: super_admin gets it by default,
-- regular admins must be explicitly granted access in the roles panel.

INSERT INTO public.permissions (code, name, description, category) VALUES
  ('ai.runtime.invoke', 'Uruchamianie runtime AI', 'Wywoływanie centralnego gatewaya AI z fallbackiem i rejestracją zużycia', 'ai')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin', id
FROM public.permissions
WHERE code = 'ai.runtime.invoke'
ON CONFLICT DO NOTHING;
