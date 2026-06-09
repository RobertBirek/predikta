-- Moduł Reklamy (plugin: ads_admin) — wyświetlanie reklam w darmowej wersji aplikacji.
-- Gatowanie: reklamy widzą użytkownicy BEZ aktywnego entitlementu wskazanego w
-- ad_settings.hide_for_entitlement (domyślnie 'no_ads') — spina się z modułem Subskrypcje
-- (plan nadający ten entitlement wyłącza reklamy). Dostawca per placement: AdSense lub
-- dowolny kod (custom). Konfiguracja w panelu; baner renderowany w UserLayout.

-- 1. Ustawienia globalne (singleton) ------------------------------------------
CREATE TABLE IF NOT EXISTS public.ad_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_enabled boolean NOT NULL DEFAULT false,
  adsense_client text NOT NULL DEFAULT '',
  hide_for_entitlement text NOT NULL DEFAULT 'no_ads',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Placementy (sloty reklamowe) ---------------------------------------------
CREATE TABLE IF NOT EXISTS public.ad_placements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT false,
  mode text NOT NULL DEFAULT 'adsense' CHECK (mode IN ('adsense', 'custom')),
  adsense_slot text NOT NULL DEFAULT '',
  custom_html text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ad_placements_code_format CHECK (code ~ '^[a-z0-9_.-]+$')
);

DROP TRIGGER IF EXISTS trg_ad_settings_updated_at ON public.ad_settings;
CREATE TRIGGER trg_ad_settings_updated_at
  BEFORE UPDATE ON public.ad_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_ad_placements_updated_at ON public.ad_placements;
CREATE TRIGGER trg_ad_placements_updated_at
  BEFORE UPDATE ON public.ad_placements
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Seed: singleton ustawień + placement banera u dołu obszaru użytkownika
INSERT INTO public.ad_settings (is_enabled, adsense_client, hide_for_entitlement)
SELECT false, '', 'no_ads'
WHERE NOT EXISTS (SELECT 1 FROM public.ad_settings);

INSERT INTO public.ad_placements (code, name, is_enabled, mode)
VALUES ('user_bottom', 'Baner u dołu (obszar użytkownika)', false, 'adsense')
ON CONFLICT (code) DO NOTHING;

-- 3. Uprawnienia --------------------------------------------------------------
INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('ads.read', 'Odczyt reklam', 'Podgląd konfiguracji reklam.', 'Reklamy'),
  ('ads.manage', 'Zarządzanie reklamami', 'Konfiguracja reklam (AdSense / kod własny) i placementów.', 'Reklamy')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name, description = EXCLUDED.description, category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'admin'::public.app_role, id FROM public.permissions WHERE code IN ('ads.read', 'ads.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id FROM public.permissions WHERE code IN ('ads.read', 'ads.manage')
ON CONFLICT (role, permission_id) DO NOTHING;

-- 4. Rejestracja modułu (plugin) ---------------------------------------------
INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('ads_admin', 'Reklamy', 'Reklamy (AdSense / kod własny) w darmowej wersji, gatowane entitlementem.', 'admin', '/admin/settings/ads', true, false, 190)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name, description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section, route_path = EXCLUDED.route_path, sort_order = EXCLUDED.sort_order;

-- 5. RLS: odczyt dla każdego zalogowanego (baner potrzebuje konfiguracji);
--    zapis tylko ads.manage. Konfiguracja nie jest sekretna (client id / sloty / kod).
ALTER TABLE public.ad_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_placements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ad_settings_read" ON public.ad_settings;
CREATE POLICY "ad_settings_read" ON public.ad_settings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "ad_settings_manage" ON public.ad_settings;
CREATE POLICY "ad_settings_manage" ON public.ad_settings FOR ALL TO authenticated
  USING (public.has_permission(auth.uid(), 'ads.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'ads.manage'));

DROP POLICY IF EXISTS "ad_placements_read" ON public.ad_placements;
CREATE POLICY "ad_placements_read" ON public.ad_placements FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "ad_placements_manage" ON public.ad_placements;
CREATE POLICY "ad_placements_manage" ON public.ad_placements FOR ALL TO authenticated
  USING (public.has_permission(auth.uid(), 'ads.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'ads.manage'));

-- 6. Audyt zmian konfiguracji reklam -----------------------------------------
CREATE OR REPLACE FUNCTION public.audit_ads_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor uuid := auth.uid();
  _id text;
BEGIN
  IF TG_OP = 'DELETE' THEN _id := OLD.id::text; ELSE _id := NEW.id::text; END IF;
  IF _actor IS NOT NULL THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (_actor, 'ads.config_changed', TG_TABLE_NAME, _id, jsonb_build_object('op', TG_OP));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_ad_settings ON public.ad_settings;
CREATE TRIGGER trg_audit_ad_settings
  AFTER INSERT OR UPDATE OR DELETE ON public.ad_settings
  FOR EACH ROW EXECUTE FUNCTION public.audit_ads_change();

DROP TRIGGER IF EXISTS trg_audit_ad_placements ON public.ad_placements;
CREATE TRIGGER trg_audit_ad_placements
  AFTER INSERT OR UPDATE OR DELETE ON public.ad_placements
  FOR EACH ROW EXECUTE FUNCTION public.audit_ads_change();
