-- Phase 12b: AI Models — permissions

INSERT INTO public.permissions (code, name, description, category) VALUES
  ('ai.models.manage', 'Zarządzanie modelami AI',  'Przypisywanie modeli do sekcji, kolejność fallback, parametry',  'ai'),
  ('ai.usage.read',    'Przeglądanie zużycia AI',  'Dostęp do dashboardu zużycia tokenów/kredytów i kosztów',        'ai'),
  ('ai.usage.write',   'Rejestrowanie zużycia AI', 'Zapis zdarzeń zużycia (ingestion / wpis ręczny)',                'ai');

-- Grant new AI permissions to super_admin
INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin', id FROM public.permissions
WHERE code IN ('ai.models.manage', 'ai.usage.read', 'ai.usage.write');

-- admin: no default AI grants — must be explicitly assigned via admin panel
