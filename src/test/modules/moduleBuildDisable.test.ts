import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * `src/config/modules.ts` czyta VITE_DISABLED_MODULES przy imporcie, więc każdy
 * przypadek ładujemy świeżo przez resetModules + dynamiczny import.
 */
async function loadModuleConfig(disabled: string | undefined) {
  vi.resetModules();
  if (disabled === undefined) {
    vi.stubEnv("VITE_DISABLED_MODULES", "");
  } else {
    vi.stubEnv("VITE_DISABLED_MODULES", disabled);
  }
  return import("@/config/modules");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isModuleBuildDisabled", () => {
  it("zwraca false, gdy env jest puste", async () => {
    const { isModuleBuildDisabled } = await loadModuleConfig("");
    expect(isModuleBuildDisabled("ai_admin")).toBe(false);
    expect(isModuleBuildDisabled("webhooks_admin")).toBe(false);
    expect(isModuleBuildDisabled("domain_draws_admin")).toBe(false);
  });

  it("wyłącza wskazane pluginy z listy CSV (z białymi znakami)", async () => {
    const { isModuleBuildDisabled } = await loadModuleConfig("ai_admin, analytics_admin, domain_draws_admin");
    expect(isModuleBuildDisabled("ai_admin")).toBe(true);
    expect(isModuleBuildDisabled("analytics_admin")).toBe(true);
    expect(isModuleBuildDisabled("domain_draws_admin")).toBe(true);
    expect(isModuleBuildDisabled("webhooks_admin")).toBe(false);
  });

  it("ignoruje klucze spoza listy pluginów (np. core lub nieznane)", async () => {
    const { isModuleBuildDisabled } = await loadModuleConfig("admin_dashboard,users,not_a_module");
    expect(isModuleBuildDisabled("admin_dashboard")).toBe(false);
    expect(isModuleBuildDisabled("users")).toBe(false);
    expect(isModuleBuildDisabled("not_a_module")).toBe(false);
  });

  it("obsługuje wartości puste/nullowe", async () => {
    const { isModuleBuildDisabled } = await loadModuleConfig("ai_admin");
    expect(isModuleBuildDisabled(null)).toBe(false);
    expect(isModuleBuildDisabled(undefined)).toBe(false);
    expect(isModuleBuildDisabled("")).toBe(false);
  });
});
