-- Ogłoszenia broadcast — plugin (is_core=false).
-- Admin publikuje komunikaty in-app (baner) dla wszystkich / wybranych ról / grup,
-- z oknem czasowym i poziomem ważności. Użytkownik może zamknąć (dismiss) ogłoszenie.
-- Wzorzec jak 20260608130000_feature_flags_module.sql.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'announcement_severity') THEN
    CREATE TYPE public.announcement_severity AS ENUM ('info', 'warning', 'critical');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'announcement_audience') THEN
    CREATE TYPE public.announcement_audience AS ENUM ('all', 'role', 'group');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  severity public.announcement_severity NOT NULL DEFAULT 'info',
  audience public.announcement_audience NOT NULL DEFAULT 'all',
  target_roles public.app_role[] NOT NULL DEFAULT ARRAY[]::public.app_role[],
  target_group_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT announcements_title_not_blank CHECK (btrim(title) <> ''),
  CONSTRAINT announcements_window_valid CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX IF NOT EXISTS idx_announcements_active ON public.announcements(is_active, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS public.announcement_dismissals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (announcement_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_announcement_dismissals_user ON public.announcement_dismissals(user_id);

DROP TRIGGER IF EXISTS trg_announcements_updated_at ON public.announcements;
CREATE TRIGGER trg_announcements_updated_at
  BEFORE UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Uprawnienia
INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('announcements.read', 'Odczyt ogłoszeń', 'Dostęp do listy ogłoszeń broadcast.', 'Ogłoszenia'),
  ('announcements.manage', 'Zarządzanie ogłoszeniami', 'Tworzenie, edycja i usuwanie ogłoszeń broadcast.', 'Ogłoszenia')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id
FROM public.permissions
WHERE code IN ('announcements.read', 'announcements.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

-- Rejestracja modułu (plugin)
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('announcements_admin', 'Ogłoszenia', 'Komunikaty in-app (baner) dla użytkowników z targetowaniem i oknem czasowym.', 'admin', '/admin/settings/announcements', true, false, 165)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

-- RLS announcements: odczyt/zapis tylko dla uprawnionych (baner czyta przez RPC SECURITY DEFINER)
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "announcements_read" ON public.announcements;
CREATE POLICY "announcements_read" ON public.announcements
  FOR SELECT TO authenticated
  USING (
    public.has_permission(auth.uid(), 'announcements.read')
    OR public.has_permission(auth.uid(), 'announcements.manage')
  );

DROP POLICY IF EXISTS "announcements_insert" ON public.announcements;
CREATE POLICY "announcements_insert" ON public.announcements
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission(auth.uid(), 'announcements.manage'));

DROP POLICY IF EXISTS "announcements_update" ON public.announcements;
CREATE POLICY "announcements_update" ON public.announcements
  FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(), 'announcements.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'announcements.manage'));

DROP POLICY IF EXISTS "announcements_delete" ON public.announcements;
CREATE POLICY "announcements_delete" ON public.announcements
  FOR DELETE TO authenticated
  USING (public.has_permission(auth.uid(), 'announcements.manage'));

-- RLS dismissals: użytkownik zarządza własnymi zamknięciami
ALTER TABLE public.announcement_dismissals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "announcement_dismissals_read_own" ON public.announcement_dismissals;
CREATE POLICY "announcement_dismissals_read_own" ON public.announcement_dismissals
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_permission(auth.uid(), 'announcements.manage'));

DROP POLICY IF EXISTS "announcement_dismissals_insert_own" ON public.announcement_dismissals;
CREATE POLICY "announcement_dismissals_insert_own" ON public.announcement_dismissals
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "announcement_dismissals_delete_own" ON public.announcement_dismissals;
CREATE POLICY "announcement_dismissals_delete_own" ON public.announcement_dismissals
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.has_permission(auth.uid(), 'announcements.manage'));

-- Aktywne, niewygaszone i niezamknięte ogłoszenia dla danego użytkownika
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
  SELECT a.id, a.title, a.body, a.severity, a.created_at
  FROM public.announcements a
  WHERE a.is_active
    AND (a.starts_at IS NULL OR a.starts_at <= now())
    AND (a.ends_at IS NULL OR a.ends_at >= now())
    AND (
      a.audience = 'all'
      OR (a.audience = 'role' AND EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = _user_id AND ur.role = ANY (a.target_roles)
      ))
      OR (a.audience = 'group' AND EXISTS (
        SELECT 1 FROM public.user_groups ug
        WHERE ug.user_id = _user_id AND ug.group_id = ANY (a.target_group_ids)
      ))
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.announcement_dismissals d
      WHERE d.announcement_id = a.id AND d.user_id = _user_id
    )
  ORDER BY
    CASE a.severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
    a.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.list_active_announcements(uuid) TO authenticated;

-- Audyt zmian
CREATE OR REPLACE FUNCTION public.audit_announcement_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _action text;
  _actor uuid := auth.uid();
  _row public.announcements;
BEGIN
  IF TG_OP = 'INSERT' THEN
    _action := 'announcement.created';
    _row := NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    _action := 'announcement.updated';
    _row := NEW;
  ELSE
    _action := 'announcement.deleted';
    _row := OLD;
  END IF;

  IF _actor IS NOT NULL THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (
      _actor,
      _action,
      'announcement',
      _row.id::text,
      jsonb_build_object(
        'title', _row.title,
        'severity', _row.severity,
        'audience', _row.audience,
        'is_active', _row.is_active,
        'starts_at', _row.starts_at,
        'ends_at', _row.ends_at
      )
    );
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_announcement_change ON public.announcements;
CREATE TRIGGER trg_audit_announcement_change
  AFTER INSERT OR UPDATE OR DELETE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.audit_announcement_change();
