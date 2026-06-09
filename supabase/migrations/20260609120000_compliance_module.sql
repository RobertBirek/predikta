-- Moduł Zgody / RODO (plugin: compliance_admin)
-- Trzy filary: katalog typów zgód (consent_types), rejestr zgód użytkowników
-- (user_consents) oraz workflow wniosków RODO (data_requests: eksport / usunięcie).
-- BEZPIECZEŃSTWO (RODO): operacje krytyczne (eksport danych, anonimizacja, zmiana
-- statusu wniosku) idą przez RPC SECURITY DEFINER z guardami roli i audytem.
-- Wzorzec jak 20260608140000_announcements_module.sql.

-- 0. Enumy --------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'data_request_type') THEN
    CREATE TYPE public.data_request_type AS ENUM ('export', 'erasure');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'data_request_status') THEN
    CREATE TYPE public.data_request_status AS ENUM ('pending', 'processing', 'completed', 'rejected');
  END IF;
END $$;

-- 1. Katalog typów zgód -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consent_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  required boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT consent_types_key_format CHECK (key ~ '^[a-z0-9_.-]+$'),
  CONSTRAINT consent_types_name_not_blank CHECK (btrim(name) <> '')
);

-- 2. Zgody użytkowników (jeden rekord per użytkownik+typ) ----------------------
CREATE TABLE IF NOT EXISTS public.user_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  consent_type_id uuid NOT NULL REFERENCES public.consent_types(id) ON DELETE CASCADE,
  granted boolean NOT NULL DEFAULT false,
  granted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, consent_type_id)
);

CREATE INDEX IF NOT EXISTS idx_user_consents_user ON public.user_consents(user_id);

-- 3. Wnioski RODO (workflow eksport / usunięcie) ------------------------------
CREATE TABLE IF NOT EXISTS public.data_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type public.data_request_type NOT NULL,
  status public.data_request_status NOT NULL DEFAULT 'pending',
  notes text NOT NULL DEFAULT '',
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  handled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_data_requests_status ON public.data_requests(status, requested_at);
CREATE INDEX IF NOT EXISTS idx_data_requests_user ON public.data_requests(user_id);

-- updated_at triggery
DROP TRIGGER IF EXISTS trg_consent_types_updated_at ON public.consent_types;
CREATE TRIGGER trg_consent_types_updated_at
  BEFORE UPDATE ON public.consent_types
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_user_consents_updated_at ON public.user_consents;
CREATE TRIGGER trg_user_consents_updated_at
  BEFORE UPDATE ON public.user_consents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_data_requests_updated_at ON public.data_requests;
CREATE TRIGGER trg_data_requests_updated_at
  BEFORE UPDATE ON public.data_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. Uprawnienia --------------------------------------------------------------
INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('compliance.read', 'Odczyt zgód i wniosków RODO', 'Podgląd typów zgód, zgód użytkowników i wniosków RODO.', 'RODO'),
  ('compliance.manage', 'Zarządzanie RODO', 'Zarządzanie typami zgód oraz obsługa wniosków RODO (eksport/usunięcie danych).', 'RODO')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

-- read: admin + super_admin; manage: admin + super_admin
INSERT INTO public.role_permissions (role, permission_id)
SELECT 'admin'::public.app_role, id FROM public.permissions WHERE code IN ('compliance.read', 'compliance.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id FROM public.permissions WHERE code IN ('compliance.read', 'compliance.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

-- 5. Rejestracja modułu (plugin) ---------------------------------------------
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('compliance_admin', 'Zgody / RODO', 'Typy zgód, rejestr zgód użytkowników i wnioski RODO (eksport / usunięcie danych).', 'admin', '/admin/settings/compliance', true, false, 170)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

-- 6. RLS ----------------------------------------------------------------------
-- consent_types: odczyt dla każdego zalogowanego (potrzebne do banera zgód);
-- zapis tylko compliance.manage.
ALTER TABLE public.consent_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "consent_types_read" ON public.consent_types;
CREATE POLICY "consent_types_read" ON public.consent_types
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "consent_types_insert" ON public.consent_types;
CREATE POLICY "consent_types_insert" ON public.consent_types
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission(auth.uid(), 'compliance.manage'));

DROP POLICY IF EXISTS "consent_types_update" ON public.consent_types;
CREATE POLICY "consent_types_update" ON public.consent_types
  FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(), 'compliance.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'compliance.manage'));

DROP POLICY IF EXISTS "consent_types_delete" ON public.consent_types;
CREATE POLICY "consent_types_delete" ON public.consent_types
  FOR DELETE TO authenticated
  USING (public.has_permission(auth.uid(), 'compliance.manage'));

-- user_consents: użytkownik zarządza własnymi zgodami; compliance.read widzi wszystkie.
ALTER TABLE public.user_consents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_consents_read" ON public.user_consents;
CREATE POLICY "user_consents_read" ON public.user_consents
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_permission(auth.uid(), 'compliance.read')
    OR public.has_permission(auth.uid(), 'compliance.manage')
  );

DROP POLICY IF EXISTS "user_consents_insert_own" ON public.user_consents;
CREATE POLICY "user_consents_insert_own" ON public.user_consents
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_consents_update_own" ON public.user_consents;
CREATE POLICY "user_consents_update_own" ON public.user_consents
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- data_requests: użytkownik składa i czyta własne wnioski; compliance.* obsługuje wszystkie.
ALTER TABLE public.data_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "data_requests_read" ON public.data_requests;
CREATE POLICY "data_requests_read" ON public.data_requests
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_permission(auth.uid(), 'compliance.read')
    OR public.has_permission(auth.uid(), 'compliance.manage')
  );

DROP POLICY IF EXISTS "data_requests_insert_own" ON public.data_requests;
CREATE POLICY "data_requests_insert_own" ON public.data_requests
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'pending' AND handled_by IS NULL);

-- Aktualizacja statusu wniosków WYŁĄCZNIE przez RPC (brak polityki UPDATE/DELETE).

-- 7. RPC: eksport własnych danych (RODO — prawo do przenoszenia) ---------------
CREATE OR REPLACE FUNCTION public.export_my_data()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _result jsonb;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Brak uwierzytelnienia';
  END IF;

  SELECT jsonb_build_object(
    'exported_at', now(),
    'user_id', _uid,
    'profile', (SELECT to_jsonb(p) FROM public.profiles p WHERE p.user_id = _uid),
    'roles', (SELECT COALESCE(jsonb_agg(ur.role), '[]'::jsonb) FROM public.user_roles ur WHERE ur.user_id = _uid),
    'consents', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'type', ct.key, 'name', ct.name, 'granted', uc.granted,
        'granted_at', uc.granted_at, 'revoked_at', uc.revoked_at
      )), '[]'::jsonb)
      FROM public.user_consents uc
      JOIN public.consent_types ct ON ct.id = uc.consent_type_id
      WHERE uc.user_id = _uid
    ),
    'data_requests', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'type', dr.type, 'status', dr.status, 'requested_at', dr.requested_at, 'completed_at', dr.completed_at
      )), '[]'::jsonb)
      FROM public.data_requests dr WHERE dr.user_id = _uid
    ),
    'audit_log', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'action', al.action, 'entity_type', al.entity_type, 'created_at', al.created_at
      ) ORDER BY al.created_at DESC), '[]'::jsonb)
      FROM public.audit_logs al WHERE al.user_id = _uid
    )
  ) INTO _result;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (_uid, 'compliance.data_exported', 'data_request', _uid::text, jsonb_build_object('self', true));

  RETURN _result;
END;
$$;

-- 8. RPC: zmiana statusu wniosku RODO ----------------------------------------
CREATE OR REPLACE FUNCTION public.set_data_request_status(
  _id uuid,
  _status public.data_request_status,
  _notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF NOT public.has_permission(_uid, 'compliance.manage') THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane compliance.manage';
  END IF;

  UPDATE public.data_requests
  SET status = _status,
      notes = COALESCE(_notes, notes),
      handled_by = _uid,
      completed_at = CASE WHEN _status IN ('completed', 'rejected') THEN now() ELSE NULL END,
      updated_at = now()
  WHERE id = _id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wniosek nie istnieje';
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (_uid, 'compliance.request_status_changed', 'data_request', _id::text,
    jsonb_build_object('status', _status));
END;
$$;

-- 9. RPC: anonimizacja użytkownika (RODO — prawo do usunięcia) -----------------
-- Operacja krytyczna i nieodwracalna: zeruje dane osobowe w profiles, dezaktywuje
-- konto, cofa zgody i domyka wnioski erasure. Tylko super_admin. Chroni ostatniego
-- super_admina przed anonimizacją.
CREATE OR REPLACE FUNCTION public.anonymize_user(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _super_count integer;
BEGIN
  IF NOT public.has_role(_uid, 'super_admin') THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagana rola super_admin';
  END IF;

  IF public.has_role(_user_id, 'super_admin') THEN
    SELECT COUNT(*) INTO _super_count FROM public.user_roles WHERE role = 'super_admin'::public.app_role;
    IF _super_count <= 1 THEN
      RAISE EXCEPTION 'Nie można zanonimizować ostatniego super_admina';
    END IF;
  END IF;

  UPDATE public.profiles
  SET first_name = '', last_name = '', avatar_url = '', phone = '',
      address = '', city = '', postal_code = '', country = '',
      company_name = '', tax_id = '',
      billing_address = '', billing_city = '', billing_postal_code = '', billing_country = '',
      account_status = 'inactive',
      deleted_at = now(),
      updated_at = now()
  WHERE user_id = _user_id;

  UPDATE public.user_consents
  SET granted = false, revoked_at = now(), updated_at = now()
  WHERE user_id = _user_id AND granted = true;

  UPDATE public.data_requests
  SET status = 'completed', handled_by = _uid, completed_at = now(), updated_at = now()
  WHERE user_id = _user_id AND type = 'erasure' AND status <> 'completed';

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (_uid, 'compliance.user_anonymized', 'user', _user_id::text,
    jsonb_build_object('target_user_id', _user_id));
END;
$$;

REVOKE ALL ON FUNCTION public.export_my_data() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_data_request_status(uuid, public.data_request_status, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.anonymize_user(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.export_my_data() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_data_request_status(uuid, public.data_request_status, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.anonymize_user(uuid) TO authenticated;

-- 10. Audyt zmian katalogu zgód i zgód użytkowników ---------------------------
CREATE OR REPLACE FUNCTION public.audit_consent_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor uuid := auth.uid();
  _action text;
  _entity text;
  _id text;
  _details jsonb;
BEGIN
  IF TG_TABLE_NAME = 'consent_types' THEN
    _entity := 'consent_type';
    IF TG_OP = 'INSERT' THEN _action := 'consent_type.created'; _id := NEW.id::text; _details := jsonb_build_object('key', NEW.key);
    ELSIF TG_OP = 'UPDATE' THEN _action := 'consent_type.updated'; _id := NEW.id::text; _details := jsonb_build_object('key', NEW.key);
    ELSE _action := 'consent_type.deleted'; _id := OLD.id::text; _details := jsonb_build_object('key', OLD.key);
    END IF;
  ELSE -- user_consents
    _entity := 'user_consent';
    IF TG_OP = 'DELETE' THEN
      _action := 'consent.deleted'; _id := OLD.id::text;
      _details := jsonb_build_object('user_id', OLD.user_id, 'consent_type_id', OLD.consent_type_id);
    ELSE
      _action := CASE WHEN NEW.granted THEN 'consent.granted' ELSE 'consent.revoked' END;
      _id := NEW.id::text;
      _details := jsonb_build_object('user_id', NEW.user_id, 'consent_type_id', NEW.consent_type_id, 'granted', NEW.granted);
    END IF;
  END IF;

  IF _actor IS NOT NULL THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (_actor, _action, _entity, _id, _details);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_consent_types ON public.consent_types;
CREATE TRIGGER trg_audit_consent_types
  AFTER INSERT OR UPDATE OR DELETE ON public.consent_types
  FOR EACH ROW EXECUTE FUNCTION public.audit_consent_change();

DROP TRIGGER IF EXISTS trg_audit_user_consents ON public.user_consents;
CREATE TRIGGER trg_audit_user_consents
  AFTER INSERT OR UPDATE OR DELETE ON public.user_consents
  FOR EACH ROW EXECUTE FUNCTION public.audit_consent_change();

-- 11. Audyt złożenia wniosku RODO --------------------------------------------
CREATE OR REPLACE FUNCTION public.audit_data_request_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (NEW.user_id, 'compliance.request_created', 'data_request', NEW.id::text,
    jsonb_build_object('type', NEW.type));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_data_request_insert ON public.data_requests;
CREATE TRIGGER trg_audit_data_request_insert
  AFTER INSERT ON public.data_requests
  FOR EACH ROW EXECUTE FUNCTION public.audit_data_request_insert();
