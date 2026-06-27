INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('draws.read', 'Odczyt losowań', 'Podgląd danych, historii i statystyk modułu losowań.', 'Losowania'),
  ('draws.sync', 'Synchronizacja losowań', 'Ręczna synchronizacja danych i przegląd jobów sync.', 'Losowania'),
  ('draws.import', 'Import losowań', 'Import CSV i innych plików do modułu losowań.', 'Losowania'),
  ('draws.manage', 'Zarządzanie losowaniami', 'Przeliczanie statystyk i operacje administracyjne modułu.', 'Losowania'),
  ('draws.settings', 'Ustawienia losowań', 'Zmiana konfiguracji modułu losowań.', 'Losowania')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'admin'::public.app_role, id
FROM public.permissions
WHERE code IN ('draws.read', 'draws.sync', 'draws.import', 'draws.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id
FROM public.permissions
WHERE code IN ('draws.read', 'draws.sync', 'draws.import', 'draws.manage', 'draws.settings')
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  (
    'domain_draws_admin',
    'Losowania',
    'Administracyjny panel importu, synchronizacji i ustawień modułu losowań.',
    'admin',
    '/admin/draws',
    true,
    false,
    190
  )
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();
