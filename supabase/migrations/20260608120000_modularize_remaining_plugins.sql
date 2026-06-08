-- Rejestracja pozostałych modułów biznesowych jako wyłączalne pluginy (is_core=false).
-- Dzięki temu AI, Webhooks, Analityka i WidgetLab można wyłączyć w /admin/modules
-- (runtime) oraz twardo z env VITE_DISABLED_MODULES (build). Moduły core pozostają
-- nietykalne. Trasy korzystają z istniejących uprawnień (ai.providers.read, settings.read),
-- więc nie dodajemy nowych permissions.

INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('ai_admin',        'AI',        'Providerzy i modele AI, pricing, budżety, zużycie.', 'admin', '/admin/settings/ai',        true, false, 155),
  ('webhooks_admin',  'Webhooks',  'Webhooki wychodzące i logi dostarczeń.',             'admin', '/admin/settings/webhooks',  true, false, 130),
  ('analytics_admin', 'Analityka', 'Integracja Google Tag Manager (telemetria).',        'admin', '/admin/settings/analytics', true, false, 135),
  ('widgetlab_admin', 'WidgetLab', 'Import motywów WidgetLab do brandingu.',             'admin', '/admin/settings/widgetlab', true, false, 125)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();
