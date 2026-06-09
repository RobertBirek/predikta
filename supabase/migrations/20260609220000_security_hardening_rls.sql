-- Security hardening: close direct RLS write paths that bypass backend guards.

-- user_roles: role mutations must go through service-role Edge Functions/backend.
DROP POLICY IF EXISTS "Admins can manage roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can insert roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can update roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can delete roles" ON public.user_roles;

CREATE OR REPLACE FUNCTION public.prevent_super_admin_role_mutation_by_non_super_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor uuid := auth.uid();
  _touches_super_admin boolean := false;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'INSERT' THEN
    _touches_super_admin := NEW.role = 'super_admin'::public.app_role;
  ELSIF TG_OP = 'UPDATE' THEN
    _touches_super_admin := OLD.role = 'super_admin'::public.app_role OR NEW.role = 'super_admin'::public.app_role;
  ELSIF TG_OP = 'DELETE' THEN
    _touches_super_admin := OLD.role = 'super_admin'::public.app_role;
  END IF;

  IF _touches_super_admin AND NOT public.has_role(_actor, 'super_admin'::public.app_role) THEN
    RAISE EXCEPTION 'Tylko super_admin może mutować role super_admin';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_super_admin_role_mutation_by_non_super_admin ON public.user_roles;
CREATE TRIGGER trg_prevent_super_admin_role_mutation_by_non_super_admin
BEFORE INSERT OR UPDATE OR DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.prevent_super_admin_role_mutation_by_non_super_admin();

-- profiles: users/admins may update profile fields, but account status is backend-only.
CREATE OR REPLACE FUNCTION public.prevent_direct_profile_status_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF OLD.account_status IS DISTINCT FROM NEW.account_status OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at THEN
    RAISE EXCEPTION 'Zmiana statusu konta wymaga zaufanej ścieżki backendowej';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_direct_profile_status_mutation ON public.profiles;
CREATE TRIGGER trg_prevent_direct_profile_status_mutation
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_profile_status_mutation();

-- api_keys: writes are performed by admincore-api service role after explicit authz.
DROP POLICY IF EXISTS "api_keys_insert_own_or_admin" ON public.api_keys;
DROP POLICY IF EXISTS "api_keys_update_own_or_admin" ON public.api_keys;
DROP POLICY IF EXISTS "api_keys_delete_admin_only" ON public.api_keys;

-- setting_history: no direct INSERT from authenticated clients.
DROP POLICY IF EXISTS "System can insert settings history" ON public.setting_history;

-- Storage admin policies must not grant broad admin access to backup/system buckets.
DROP POLICY IF EXISTS "storage_admin_buckets_read" ON storage.buckets;
CREATE POLICY "storage_admin_buckets_read" ON storage.buckets
  FOR SELECT TO authenticated
  USING (
    id <> 'backups'
    AND (
      public.has_permission(auth.uid(), 'storage.read')
      OR public.has_permission(auth.uid(), 'storage.manage')
    )
  );

DROP POLICY IF EXISTS "storage_admin_objects_read" ON storage.objects;
CREATE POLICY "storage_admin_objects_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id <> 'backups'
    AND (
      public.has_permission(auth.uid(), 'storage.read')
      OR public.has_permission(auth.uid(), 'storage.manage')
    )
  );

DROP POLICY IF EXISTS "storage_admin_objects_insert" ON storage.objects;
CREATE POLICY "storage_admin_objects_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id <> 'backups' AND public.has_permission(auth.uid(), 'storage.manage'));

DROP POLICY IF EXISTS "storage_admin_objects_update" ON storage.objects;
CREATE POLICY "storage_admin_objects_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id <> 'backups' AND public.has_permission(auth.uid(), 'storage.manage'))
  WITH CHECK (bucket_id <> 'backups' AND public.has_permission(auth.uid(), 'storage.manage'));

DROP POLICY IF EXISTS "storage_admin_objects_delete" ON storage.objects;
CREATE POLICY "storage_admin_objects_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id <> 'backups' AND public.has_permission(auth.uid(), 'storage.manage'));

-- SECURITY DEFINER helpers must not let ordinary users evaluate other users' targeting.
CREATE OR REPLACE FUNCTION public.is_feature_enabled(_flag_key text, _user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _flag public.feature_flags;
  _effective_user_id uuid := auth.uid();
  _has_targeting boolean;
BEGIN
  IF _user_id IS NOT NULL AND _user_id <> auth.uid() THEN
    IF public.has_permission(auth.uid(), 'feature_flags.read') OR public.has_permission(auth.uid(), 'feature_flags.manage') THEN
      _effective_user_id := _user_id;
    END IF;
  END IF;

  SELECT * INTO _flag FROM public.feature_flags WHERE key = _flag_key;

  IF NOT FOUND OR NOT _flag.is_enabled THEN
    RETURN false;
  END IF;

  _has_targeting := cardinality(_flag.target_roles) > 0 OR cardinality(_flag.target_group_ids) > 0;

  IF NOT _has_targeting THEN
    IF _effective_user_id IS NULL THEN
      RETURN _flag.rollout_percent >= 100;
    END IF;
    RETURN (abs(hashtext(_flag_key || _effective_user_id::text)) % 100) < _flag.rollout_percent;
  END IF;

  IF _effective_user_id IS NULL THEN
    RETURN false;
  END IF;

  IF cardinality(_flag.target_roles) > 0 AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _effective_user_id AND ur.role = ANY (_flag.target_roles)
  ) THEN
    RETURN true;
  END IF;

  IF cardinality(_flag.target_group_ids) > 0 AND EXISTS (
    SELECT 1 FROM public.user_groups ug
    WHERE ug.user_id = _effective_user_id AND ug.group_id = ANY (_flag.target_group_ids)
  ) THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_active_announcements(_user_id uuid DEFAULT auth.uid())
RETURNS TABLE (
  id uuid,
  title text,
  body text,
  severity public.announcement_severity,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH effective AS (
    SELECT CASE
      WHEN _user_id IS NOT NULL
        AND _user_id <> auth.uid()
        AND (public.has_permission(auth.uid(), 'announcements.read') OR public.has_permission(auth.uid(), 'announcements.manage'))
      THEN _user_id
      ELSE auth.uid()
    END AS user_id
  )
  SELECT a.id, a.title, a.body, a.severity, a.created_at
  FROM public.announcements a
  CROSS JOIN effective e
  WHERE a.is_active
    AND (a.starts_at IS NULL OR a.starts_at <= now())
    AND (a.ends_at IS NULL OR a.ends_at >= now())
    AND (
      a.audience = 'all'
      OR (a.audience = 'role' AND EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = e.user_id AND ur.role = ANY (a.target_roles)
      ))
      OR (a.audience = 'group' AND EXISTS (
        SELECT 1 FROM public.user_groups ug
        WHERE ug.user_id = e.user_id AND ug.group_id = ANY (a.target_group_ids)
      ))
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.announcement_dismissals d
      WHERE d.announcement_id = a.id AND d.user_id = e.user_id
    )
  ORDER BY
    CASE a.severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
    a.created_at DESC;
$$;
