import { expect, test } from "@playwright/test";

for (const width of [360, 1440]) {
  test(`logowanie: klawiatura i walidacja przy szerokości ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 800 });
    const origin = new URL(baseURL!).origin;
    // Test the anonymous form in isolation, without submitting credentials.
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/bootstrap/status") {
        return route.fulfill({
          json: {
            status: "ready",
            active_connection: { supabase_url: origin, anon_key: "test" },
            checks: { issues: [] },
          },
        });
      }
      if (url.pathname === "/rest/v1/rpc/get_setup_status") return route.fulfill({ json: true });
      if (/^\/(rest|api|auth)\//.test(url.pathname)) return route.fulfill({ json: [] });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto("/login");
    const password = page.getByLabel("Hasło", { exact: true });
    await password.focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Pokaż hasło" })).toBeFocused();
    await page.keyboard.press("Space");
    await expect(password).toHaveAttribute("type", "text");
    await page.keyboard.press("Space");
    await expect(password).toHaveAttribute("type", "password");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Zaloguj się" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(password).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Email")).toHaveAccessibleDescription(/Adres e-mail jest wymagany/);
    const scrollWidth = await page.locator("html").evaluate((root: { scrollWidth: number }) => root.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(width);
  });
}
