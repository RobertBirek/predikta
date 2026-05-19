-- Phase 12: AI Providers Foundation — permissions

INSERT INTO public.permissions (code, name, description, category) VALUES
  ('ai.providers.read',   'Przeglądanie AI Providers',   'Dostęp do listy i szczegółów providerów AI',            'ai'),
  ('ai.providers.manage', 'Zarządzanie AI Providers',    'Tworzenie, edycja i konfiguracja providerów AI',         'ai'),
  ('ai.providers.test',   'Testowanie AI Providers',     'Testowanie połączenia z providerem AI',                  'ai'),
  ('ai.providers.sync',   'Synchronizacja AI Providers', 'Synchronizacja modeli, cenników i kursów walut',         'ai'),
  ('ai.providers.delete', 'Usuwanie AI Providers',       'Trwałe usuwanie providerów AI',                         'ai'),
  ('ai.pricing.read',     'Przeglądanie cenników AI',    'Dostęp do cenników modeli AI i kursów walut',            'ai'),
  ('ai.budget.manage',    'Zarządzanie budżetem AI',     'Konfiguracja i monitorowanie budżetów providerów AI',    'ai');

-- Grant all AI permissions to super_admin
INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin', id FROM public.permissions
WHERE code IN (
  'ai.providers.read', 'ai.providers.manage', 'ai.providers.test',
  'ai.providers.sync', 'ai.providers.delete', 'ai.pricing.read', 'ai.budget.manage'
);

-- admin: no default AI grants — must be explicitly assigned via admin panel
