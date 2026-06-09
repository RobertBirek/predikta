-- Moduł Subskrypcje / Plany (plugin: subscriptions_admin)
-- NIE tworzy nowych tabel — nadbudowa nad istniejącym schematem płatności:
--   * payment_plans          (katalog planów + entitlement_keys, zarządzany w payments_admin)
--   * user_plan_entitlements (nadane uprawnienia; źródło 'payment'|'subscription'|'manual')
-- Ten moduł dodaje BRAKUJĄCĄ warstwę: ręczne przyznawanie/odbieranie planów użytkownikom
-- przez admina (source='manual') oraz podgląd wszystkich subskrypcji. Entitlementy planu
-- gatują inne pluginy (system_modules.required_entitlement_key + get_active_entitlement_keys).
-- Operacje krytyczne idą przez RPC SECURITY DEFINER z guardem subscriptions.manage + audytem.

-- 1. Uprawnienia --------------------------------------------------------------
INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('subscriptions.read', 'Odczyt subskrypcji', 'Podgląd planów i aktywnych subskrypcji użytkowników.', 'Subskrypcje'),
  ('subscriptions.manage', 'Zarządzanie subskrypcjami', 'Ręczne przyznawanie i odbieranie planów użytkownikom.', 'Subskrypcje')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'admin'::public.app_role, id FROM public.permissions WHERE code IN ('subscriptions.read', 'subscriptions.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id FROM public.permissions WHERE code IN ('subscriptions.read', 'subscriptions.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

-- 2. Rejestracja modułu (plugin) ---------------------------------------------
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('subscriptions_admin', 'Subskrypcje / Plany', 'Ręczne przyznawanie planów użytkownikom i podgląd aktywnych subskrypcji.', 'admin', '/admin/settings/subscriptions', true, false, 148)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

-- 3. RLS: dodatkowy odczyt user_plan_entitlements dla subscriptions.read -------
-- (polityka payments dawała wgląd tylko właścicielowi lub payments.read; subskrypcje
--  to osobne uprawnienie — dokładamy ADDITIVE politykę, nie ruszając istniejącej)
DROP POLICY IF EXISTS "user_plan_entitlements_subscriptions_read" ON public.user_plan_entitlements;
CREATE POLICY "user_plan_entitlements_subscriptions_read" ON public.user_plan_entitlements
  FOR SELECT TO authenticated
  USING (
    public.has_permission(auth.uid(), 'subscriptions.read')
    OR public.has_permission(auth.uid(), 'subscriptions.manage')
  );

-- 4. RPC: przyznaj plan użytkownikowi (ręczna subskrypcja) ---------------------
CREATE OR REPLACE FUNCTION public.grant_user_plan(
  _user_id uuid,
  _plan_id uuid,
  _expires_at timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _keys text[];
  _duration integer;
  _expires timestamptz;
  _id uuid;
BEGIN
  IF NOT public.has_permission(_uid, 'subscriptions.manage') THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane subscriptions.manage';
  END IF;

  SELECT entitlement_keys, duration_days INTO _keys, _duration
  FROM public.payment_plans WHERE id = _plan_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Plan nie istnieje lub jest nieaktywny';
  END IF;

  -- jawna data wygaśnięcia ma pierwszeństwo; w jej braku liczymy z duration_days planu
  _expires := COALESCE(
    _expires_at,
    CASE WHEN _duration IS NOT NULL THEN now() + make_interval(days => _duration) ELSE NULL END
  );

  INSERT INTO public.user_plan_entitlements
    (user_id, plan_id, source, provider_key, status, entitlement_keys, starts_at, expires_at)
  VALUES
    (_user_id, _plan_id, 'manual', 'manual', 'active', COALESCE(_keys, ARRAY[]::text[]), now(), _expires)
  RETURNING id INTO _id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (_uid, 'subscription.granted', 'user_plan_entitlement', _id::text,
    jsonb_build_object('target_user_id', _user_id, 'plan_id', _plan_id, 'expires_at', _expires));

  RETURN _id;
END;
$$;

-- 5. RPC: odbierz (revoke) subskrypcję ---------------------------------------
CREATE OR REPLACE FUNCTION public.revoke_user_plan(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _target uuid;
BEGIN
  IF NOT public.has_permission(_uid, 'subscriptions.manage') THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane subscriptions.manage';
  END IF;

  UPDATE public.user_plan_entitlements
  SET status = 'revoked', updated_at = now()
  WHERE id = _id
  RETURNING user_id INTO _target;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subskrypcja nie istnieje';
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (_uid, 'subscription.revoked', 'user_plan_entitlement', _id::text,
    jsonb_build_object('target_user_id', _target));
END;
$$;

-- 6. RPC: lista subskrypcji z danymi planu i użytkownika ----------------------
CREATE OR REPLACE FUNCTION public.list_user_subscriptions(_limit integer DEFAULT 200)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  user_email text,
  user_name text,
  plan_id uuid,
  plan_name text,
  status text,
  source text,
  entitlement_keys text[],
  starts_at timestamptz,
  expires_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.has_permission(auth.uid(), 'subscriptions.read') OR public.has_permission(auth.uid(), 'subscriptions.manage')) THEN
    RAISE EXCEPTION 'Brak uprawnień: wymagane subscriptions.read';
  END IF;

  RETURN QUERY
    SELECT e.id, e.user_id, u.email::text,
           btrim(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')),
           e.plan_id, pl.name, e.status, e.source, e.entitlement_keys, e.starts_at, e.expires_at
    FROM public.user_plan_entitlements e
    LEFT JOIN auth.users u ON u.id = e.user_id
    LEFT JOIN public.profiles p ON p.user_id = e.user_id
    LEFT JOIN public.payment_plans pl ON pl.id = e.plan_id
    ORDER BY e.created_at DESC
    LIMIT LEAST(GREATEST(_limit, 1), 1000);
END;
$$;

REVOKE ALL ON FUNCTION public.grant_user_plan(uuid, uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.revoke_user_plan(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_user_subscriptions(integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.grant_user_plan(uuid, uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_user_plan(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_user_subscriptions(integer) TO authenticated;
