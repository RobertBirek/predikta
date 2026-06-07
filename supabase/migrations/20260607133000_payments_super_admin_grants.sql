INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id
FROM public.permissions
WHERE code IN ('payments.read', 'payments.manage', 'payments.events.read')
ON CONFLICT (role, permission_id) DO NOTHING;
