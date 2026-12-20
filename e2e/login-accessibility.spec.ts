import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  // Isolate anonymous pages; no credentials or form data leave the browser.
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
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
    return route.continue();
  });
});

test("przy 320 px nagłówek i obie decyzje o cookies mieszczą się na ekranie", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route("**/rest/v1/cookie_consent_settings?*", (route) =>
    route.fulfill({ json: { enabled: true, title: "Cookies", description: "Wybierz cele." } }),
  );
  await page.goto("/cookies");
  const header = page.getByRole("banner");
  await expect(page.getByRole("button", { name: "Akceptuję" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Odrzucam" })).toBeInViewport({ ratio: 1 });
  await expect(header.getByRole("link", { name: "Zaloguj się" })).toBeInViewport({ ratio: 1 });
  await expect(header.getByRole("link", { name: "Rejestracja" })).toBeInViewport({ ratio: 1 });
  expect(await page.locator("html").evaluate((root: { scrollWidth: number }) => root.scrollWidth)).toBeLessThanOrEqual(
    320,
  );
});

test("newsletter: etykieta, komunikat o błędzie i ponowienie zapisu na telefonie", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route("**/rest/v1/landing_sections?*", (route) =>
    route.fulfill({
      json: [{ id: "n", is_published: true, section_type: "newsletter", auth_visibility: "all", content: {} }],
    }),
  );
  await page.route("**/api/auth/newsletter", (route) => route.fulfill({ json: { success: true } }));
  await page.route(
    "**/api/auth/newsletter",
    (route) => route.fulfill({ status: 503, json: { error: "diagnostics" } }),
    {
      times: 1,
    },
  );
  await page.goto("/");
  const main = page.getByRole("main");
  const email = main.getByRole("textbox");
  await expect(email).toHaveAccessibleName(/e-mail/i);
  expect(await main.evaluate((root: { scrollWidth: number }) => root.scrollWidth)).toBeLessThanOrEqual(320);
  await email.fill("test@example.invalid");
  const submit = main.getByRole("button", { name: "Zapisz się" });
  await submit.click();
  await expect(main.getByRole("alert")).toBeVisible();
  await expect(main.getByRole("alert")).not.toContainText("diagnostics");
  await submit.click();
  await expect(main.getByRole("status")).toContainText(/24 godzin/);
});

for (const width of [360, 1440]) {
  test(`logowanie: klawiatura i walidacja przy szerokości ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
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
    await expect(page.getByRole("button", { name: "Ustawienia cookies" })).toBeVisible();
  });
}
