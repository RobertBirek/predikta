import { expect, test } from "@playwright/test";

test("production login page loads without browser errors", async ({ page }) => {
  const browserErrors: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") {
      browserErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    browserErrors.push(error.message);
  });

  await page.goto("/login", { waitUntil: "networkidle" });

  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Hasło", { exact: true })).toHaveAttribute("type", "password");
  await expect(page.getByRole("button", { name: "Zaloguj się" })).toBeVisible();

  expect(browserErrors).toEqual([]);
});

test("bootstrap status endpoint reports ready", async ({ request }) => {
  const response = await request.get("/api/bootstrap/status");
  expect(response.ok()).toBe(true);

  const body = await response.json();
  expect(body.status).toBe("ready");
  expect(body.checks?.issues ?? []).toEqual([]);
});
