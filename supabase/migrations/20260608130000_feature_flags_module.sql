-- Feature Flags — plugin (is_core=false).
-- Flagi funkcji wewnątrz aplikacji biznesowej: globalny on/off + rollout procentowy
-- lub targetowanie po rolach/grupach. Wzorzec jak 20260607140000_api_keys_module.sql.

CREATE TABLE IF NOT EXISTS public.feature_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_enabled boolean NOT NULL DEFAULT false,
  rollout_percent integer NOT NULL DEFAULT 100,
  target_roles public.app_role[] NOT NULL DEFAULT ARRAY[]::public.app_role[],
  target_group_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feature_flags_key_format CHECK (key ~ '^[a-z0-9_.-]+$'),
  CONSTRAINT feature_flags_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT feature_flags_rollout_range CHECK (rollout_percent BETWEEN 0 AND 100)
);

CREATE INDEX IF NOT EXISTS idx_feature_flags_key ON public.feature_flags(key);

DROP TRIGGER IF EXISTS trg_feature_flags_updated_at ON public.feature_flags;
CREATE TRIGGER trg_feature_flags_updated_at
  BEFORE UPDATE ON public.feature_flags
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Uprawnienia
INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('feature_flags.read', 'Odczyt flag funkcji', 'Dostęp do listy flag funkcji.', 'Flagi funkcji'),
  ('feature_flags.manage', 'Zarządzanie flagami funkcji', 'Tworzenie, edycja i usuwanie flag funkcji.', 'Flagi funkcji')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id
FROM public.permissions
WHERE code IN ('feature_flags.read', 'feature_flags.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

-- Rejestracja modułu (plugin)
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('feature_flags_admin', 'Flagi funkcji', 'Flagi funkcji: rollout procentowy i targetowanie po rolach/grupach.', 'admin', '/admin/settings/feature-flags', true, false, 160)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

-- RLS: odczyt dla uprawnionych, zapis tylko z feature_flags.manage
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feature_flags_read" ON public.feature_flags;
CREATE POLICY "feature_flags_read" ON public.feature_flags
  FOR SELECT TO authenticated
  USING (
    public.has_permission(auth.uid(), 'feature_flags.read')
    OR public.has_permission(auth.uid(), 'feature_flags.manage')
  );

DROP POLICY IF EXISTS "feature_flags_insert" ON public.feature_flags;
CREATE POLICY "feature_flags_insert" ON public.feature_flags
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission(auth.uid(), 'feature_flags.manage'));

DROP POLICY IF EXISTS "feature_flags_update" ON public.feature_flags;
CREATE POLICY "feature_flags_update" ON public.feature_flags
  FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(), 'feature_flags.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'feature_flags.manage'));

DROP POLICY IF EXISTS "feature_flags_delete" ON public.feature_flags;
CREATE POLICY "feature_flags_delete" ON public.feature_flags
  FOR DELETE TO authenticated
  USING (public.has_permission(auth.uid(), 'feature_flags.manage'));

-- Ewaluacja flagi dla użytkownika (SECURITY DEFINER — omija RLS dla samego sprawdzenia).
-- Semantyka:
--   wyłączona flaga → false;
--   brak targetowania (puste role i grupy) → rollout procentowy (100 = wszyscy);
--   targetowanie ustawione → dopasowanie po roli LUB grupie (rollout ignorowany).
CREATE OR REPLACE FUNCTION public.is_feature_enabled(_flag_key text, _user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _flag public.feature_flags;
  _has_targeting boolean;
BEGIN
  SELECT * INTO _flag FROM public.feature_flags WHERE key = _flag_key;

  IF NOT FOUND OR NOT _flag.is_enabled THEN
    RETURN false;
  END IF;

  _has_targeting := cardinality(_flag.target_roles) > 0 OR cardinality(_flag.target_group_ids) > 0;

  IF NOT _has_targeting THEN
    IF _user_id IS NULL THEN
      RETURN _flag.rollout_percent >= 100;
    END IF;
    RETURN (abs(hashtext(_flag_key || _user_id::text)) % 100) < _flag.rollout_percent;
  END IF;

  IF _user_id IS NULL THEN
    RETURN false;
  END IF;

  -- dopasowanie po roli
  IF cardinality(_flag.target_roles) > 0 AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id AND ur.role = ANY (_flag.target_roles)
  ) THEN
    RETURN true;
  END IF;

  -- dopasowanie po grupie
  IF cardinality(_flag.target_group_ids) > 0 AND EXISTS (
    SELECT 1 FROM public.user_groups ug
    WHERE ug.user_id = _user_id AND ug.group_id = ANY (_flag.target_group_ids)
  ) THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_feature_enabled(text, uuid) TO authenticated;

-- Audyt zmian
CREATE OR REPLACE FUNCTION public.audit_feature_flag_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _action text;
  _actor uuid := auth.uid();
  _row public.feature_flags;
BEGIN
  IF TG_OP = 'INSERT' THEN
    _action := 'feature_flag.created';
    _row := NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    _action := 'feature_flag.updated';
    _row := NEW;
  ELSE
    _action := 'feature_flag.deleted';
    _row := OLD;
  END IF;

  IF _actor IS NOT NULL THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (
      _actor,
      _action,
      'feature_flag',
      _row.id::text,
      jsonb_build_object(
        'key', _row.key,
        'is_enabled', _row.is_enabled,
        'rollout_percent', _row.rollout_percent,
        'target_roles', _row.target_roles,
        'target_group_ids', _row.target_group_ids
      )
    );
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_feature_flag_change ON public.feature_flags;
CREATE TRIGGER trg_audit_feature_flag_change
  AFTER INSERT OR UPDATE OR DELETE ON public.feature_flags
  FOR EACH ROW EXECUTE FUNCTION public.audit_feature_flag_change();
