/**
 * Taksonomia modułów: CORE vs PLUGIN oraz warstwa build-time wyłączania.
 *
 * - Moduły CORE (np. users, roles, audit, branding, smtp, dashboard) nie mają wpisu
 *   w `system_modules` jako wyłączalne lub są oznaczone `is_core=true` — zawsze aktywne.
 * - Moduły PLUGIN można wyłączyć:
 *     • runtime  → przełącznik w /admin/modules (kolumna `is_enabled` w `system_modules`),
 *     • build    → zmienna env `VITE_DISABLED_MODULES` (CSV kluczy) — twarde wyłączenie
 *                  per wdrożenie, niezależne od stanu w bazie.
 *
 * Aby dodać nowy plugin: dopisz jego `key` do PLUGIN_MODULE_KEYS, zarejestruj wiersz
 * w `system_modules` (migracja) i przypnij `moduleKey` w route-config.ts.
 */

/** Kanoniczna lista kluczy modułów-pluginów (jedno źródło prawdy). */
export const PLUGIN_MODULE_KEYS = [
  "payments",
  "payments_admin",
  "api_admin",
  "ai_admin",
  "webhooks_admin",
  "analytics_admin",
  "widgetlab_admin",
  "feature_flags_admin",
  "announcements_admin",
  "storage_admin",
  "jobs_admin",
  "compliance_admin",
  "subscriptions_admin",
  "support_admin",
  "support",
  "ads_admin",
  "surveys_admin",
  "surveys",
  "domain_draws",
  "domain_draws_admin",
] as const;

export type PluginModuleKey = (typeof PLUGIN_MODULE_KEYS)[number];

const PLUGIN_KEY_SET = new Set<string>(PLUGIN_MODULE_KEYS);

/** Klucze wyłączone na etapie buildu przez VITE_DISABLED_MODULES (CSV). */
const buildDisabledModuleKeys = new Set<string>(
  (import.meta.env.VITE_DISABLED_MODULES ?? "")
    .split(",")
    .map((entry: string) => entry.trim())
    .filter(Boolean),
);

/**
 * Czy moduł jest twardo wyłączony przez konfigurację build/env.
 * Działa wyłącznie dla pluginów — moduły core ignorują env.
 */
export function isModuleBuildDisabled(key: string | null | undefined): boolean {
  if (!key || !PLUGIN_KEY_SET.has(key)) return false;
  return buildDisabledModuleKeys.has(key);
}
