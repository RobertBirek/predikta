-- Moduł Storage / Pliki (plugin: storage_admin)
-- Bez nowej tabeli aplikacyjnej — przeglądarka operuje na natywnym Supabase Storage
-- (storage.buckets / storage.objects). Migracja rejestruje uprawnienia, wpis modułu
-- oraz ADDYTYWNE polityki RLS dające adminom dostęp do bucketów i obiektów.
-- Polityki są permisywne (OR) i nie zdejmują istniejących reguł (avatars, branding itp.).

-- 1. Uprawnienia
INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('storage.read', 'Odczyt plików', 'Przeglądanie bucketów i obiektów w Storage.', 'Storage'),
  ('storage.manage', 'Zarządzanie plikami', 'Upload, usuwanie i zarządzanie obiektami oraz bucketami.', 'Storage')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

-- 2. Przypisanie ról: super_admin i admin (operacyjne narzędzie panelu)
INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id
FROM public.permissions
WHERE code IN ('storage.read', 'storage.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'admin'::public.app_role, id
FROM public.permissions
WHERE code IN ('storage.read', 'storage.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

-- 3. Rejestracja modułu (plugin, domyślnie włączony, wyłączalny)
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('storage_admin', 'Storage / Pliki', 'Przeglądarka bucketów i obiektów Supabase Storage.', 'admin', '/admin/settings/storage', true, false, 185)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

-- 4. Polityki RLS dla Storage (addytywne, dla adminów z uprawnieniami)
--    storage.buckets — odczyt listy bucketów.
DROP POLICY IF EXISTS "storage_admin_buckets_read" ON storage.buckets;
CREATE POLICY "storage_admin_buckets_read" ON storage.buckets
  FOR SELECT TO authenticated
  USING (
    public.has_permission(auth.uid(), 'storage.read')
    OR public.has_permission(auth.uid(), 'storage.manage')
  );

--    storage.objects — odczyt (lista/pobieranie).
DROP POLICY IF EXISTS "storage_admin_objects_read" ON storage.objects;
CREATE POLICY "storage_admin_objects_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    public.has_permission(auth.uid(), 'storage.read')
    OR public.has_permission(auth.uid(), 'storage.manage')
  );

--    storage.objects — upload (insert).
DROP POLICY IF EXISTS "storage_admin_objects_insert" ON storage.objects;
CREATE POLICY "storage_admin_objects_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission(auth.uid(), 'storage.manage'));

--    storage.objects — nadpisanie (update, np. upsert/move).
DROP POLICY IF EXISTS "storage_admin_objects_update" ON storage.objects;
CREATE POLICY "storage_admin_objects_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(), 'storage.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'storage.manage'));

--    storage.objects — usuwanie.
DROP POLICY IF EXISTS "storage_admin_objects_delete" ON storage.objects;
CREATE POLICY "storage_admin_objects_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (public.has_permission(auth.uid(), 'storage.manage'));
