CREATE TABLE IF NOT EXISTS public.api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT ARRAY['read']::text[],
  is_active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT api_keys_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT api_keys_prefix_not_blank CHECK (btrim(key_prefix) <> ''),
  CONSTRAINT api_keys_scopes_not_empty CHECK (cardinality(scopes) > 0),
  CONSTRAINT api_keys_scopes_allowed CHECK (scopes <@ ARRAY['read', 'write', 'admin']::text[]),
  CONSTRAINT api_keys_expires_future CHECK (expires_at IS NULL OR expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_api_keys_owner_created_at ON public.api_keys(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_keys_active_hash ON public.api_keys(key_hash) WHERE revoked_at IS NULL AND is_active = true;

DROP TRIGGER IF EXISTS trg_api_keys_updated_at ON public.api_keys;
CREATE TRIGGER trg_api_keys_updated_at
  BEFORE UPDATE ON public.api_keys
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('api.keys.read', 'Odczyt kluczy API', 'Dostęp do listy kluczy API użytkowników.', 'API'),
  ('api.keys.manage', 'Zarządzanie kluczami API', 'Tworzenie, rotacja i unieważnianie kluczy API.', 'API')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id
FROM public.permissions
WHERE code IN ('api.keys.read', 'api.keys.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('api_admin', 'API', 'Klucze API dla użytkowników i integracji zewnętrznych.', 'admin', '/admin/settings/api', true, false, 150)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "api_keys_read_own_or_admin" ON public.api_keys;
CREATE POLICY "api_keys_read_own_or_admin" ON public.api_keys
  FOR SELECT TO authenticated
  USING (
    owner_user_id = auth.uid()
    OR public.has_permission(auth.uid(), 'api.keys.read')
    OR public.has_permission(auth.uid(), 'api.keys.manage')
  );

DROP POLICY IF EXISTS "api_keys_insert_own_or_admin" ON public.api_keys;
CREATE POLICY "api_keys_insert_own_or_admin" ON public.api_keys
  FOR INSERT TO authenticated
  WITH CHECK (
    owner_user_id = auth.uid()
    OR public.has_permission(auth.uid(), 'api.keys.manage')
  );

DROP POLICY IF EXISTS "api_keys_update_own_or_admin" ON public.api_keys;
CREATE POLICY "api_keys_update_own_or_admin" ON public.api_keys
  FOR UPDATE TO authenticated
  USING (
    owner_user_id = auth.uid()
    OR public.has_permission(auth.uid(), 'api.keys.manage')
  )
  WITH CHECK (
    owner_user_id = auth.uid()
    OR public.has_permission(auth.uid(), 'api.keys.manage')
  );

DROP POLICY IF EXISTS "api_keys_delete_admin_only" ON public.api_keys;
CREATE POLICY "api_keys_delete_admin_only" ON public.api_keys
  FOR DELETE TO authenticated
  USING (public.has_permission(auth.uid(), 'api.keys.manage'));

CREATE OR REPLACE FUNCTION public.audit_api_key_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _action text;
  _actor uuid := auth.uid();
  _row public.api_keys;
BEGIN
  IF TG_OP = 'INSERT' THEN
    _action := 'api_key.created';
    _row := NEW;
  ELSIF TG_OP = 'UPDATE' AND OLD.key_hash IS DISTINCT FROM NEW.key_hash THEN
    _action := 'api_key.rotated';
    _row := NEW;
  ELSIF TG_OP = 'UPDATE' AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
    _action := 'api_key.revoked';
    _row := NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    _action := 'api_key.updated';
    _row := NEW;
  ELSE
    _action := 'api_key.deleted';
    _row := OLD;
  END IF;

  IF _actor IS NOT NULL THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (
      _actor,
      _action,
      'api_key',
      _row.id::text,
      jsonb_build_object(
        'owner_user_id', _row.owner_user_id,
        'key_prefix', _row.key_prefix,
        'scopes', _row.scopes,
        'is_active', _row.is_active,
        'expires_at', _row.expires_at,
        'revoked_at', _row.revoked_at
      )
    );
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_api_key_change ON public.api_keys;
CREATE TRIGGER trg_audit_api_key_change
  AFTER INSERT OR UPDATE OR DELETE ON public.api_keys
  FOR EACH ROW EXECUTE FUNCTION public.audit_api_key_change();
