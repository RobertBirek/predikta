import { expect, test, type Page } from "@playwright/test";

// Local browser-only fixtures. Never send a synthetic session to a remote server.
async function workspace(page: Page, origin: string) {
  const id = "00000000-0000-4000-8000-000000000001";
  const user = {
    id,
    email: "tester@example.invalid",
    role: "authenticated",
    factors: [],
    app_metadata: {},
    user_metadata: {},
  };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const session = {
    user,
    expires_at: exp,
    refresh_token: "fixture",
    access_token: `${encode({ alg: "HS256" })}.${encode({ sub: id, exp, aal: "aal1" })}.dGVzdA`,
  };
  await page.addInitScript(
    `if(location.origin === ${JSON.stringify(origin)}) localStorage.setItem("sb-${new URL(origin).hostname.split(".")[0]}-auth-token", ${JSON.stringify(JSON.stringify(session))})`,
  );
  const responses: Record<string, unknown> = {
    get_setup_status: true,
    "lab-reports": { daily: [], weekly: [], pending: [], analyses: [] },
    get_session_policy: { enabled: false, required: false, verified: false, age_required: false },
    user,
    user_roles: [{ role: "super_admin" }],
    consent_types: ["Zapis", "Analityka"].map((name, index) => ({
      id: String(index),
      key: `test_${index}`,
      name,
      required: false,
      is_active: true,
      sort_order: index,
    })),
    profiles: [{ id, user_id: id, account_status: "active", onboarding_completed: true, first_name: "Anna" }],
    draw_games: [
      {
        id,
        key: "test",
        name: "Gra testowa",
        is_active: true,
        main_numbers_count: 6,
        main_numbers_min: 1,
        main_numbers_max: 49,
        special_numbers_count: 0,
      },
    ],
    draw_results: [
      {
        id,
        game_id: id,
        draw_date: "2026-10-12T12:00:00Z",
        draw_system_id: 123,
        main_numbers: [1, 2, 3, 4, 5, 6],
        special_numbers: [],
      },
    ],
  };
  await page.routeWebSocket("**/*", () => {});
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/bootstrap/status")
      return route.fulfill({
        json: {
          status: "ready",
          active_connection: { supabase_url: origin, anon_key: "test" },
          checks: { issues: [] },
        },
      });
    if (/^\/(rest|api|auth|functions)\//.test(url.pathname)) {
      const value = responses[url.pathname.split("/").pop()!] ?? [];
      const single = route.request().headers().accept?.includes("vnd.pgrst.object");
      return route.fulfill({ json: single && Array.isArray(value) ? (value[0] ?? {}) : value });
    }
    return route.request().method() === "GET" ? route.continue() : route.abort();
  });
}

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page, baseURL }) => {
  const url = new URL(baseURL!);
  test.skip(!["localhost", "127.0.0.1"].includes(url.hostname), "Lokalny test UI");
  await workspace(page, url.origin);
});

for (const width of [360, 1440]) {
  test(`Historia: bramka wieku przed wynikami, ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await page.goto("/draws/history");
    const gate = page.getByRole("alertdialog", { name: "Weryfikacja wieku" });
    await expect(gate).toBeVisible();
    const result = page.getByText("#123", { exact: true });
    await expect(result).toHaveCount(0);
    await gate.getByRole("button", { name: /Mam ukończone/ }).click();
    await expect(result).toBeVisible();
    await expect(page.getByRole("button", { name: "Powiadomienia" })).toBeVisible();
  });

  test(`RODO: nawigacja klawiaturą i szerokość strony, ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await page.goto("/admin/settings/compliance");
    await expect(page.getByRole("cell", { name: "Analityka" })).toBeVisible();
    const fits = () => page.locator("html").evaluate((el: { scrollWidth: number }) => el.scrollWidth);
    expect(await fits()).toBeLessThanOrEqual(width);
    await expect(page.getByRole("button", { name: "Następna strona" })).toBeDisabled();
    const sort = page.getByRole("button", { name: "Nazwa", exact: true });
    await sort.press("Enter");
    await expect(page.getByRole("columnheader", { name: "Nazwa" })).toHaveAttribute("aria-sort", "ascending");
    await expect(page.getByRole("row").nth(1)).toContainText("Analityka");
    await sort.press("Space");
    await expect(page.getByRole("row").nth(1)).toContainText("Zapis");
    await page.getByRole("tab", { name: "Typy zgód" }).press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Wnioski RODO" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Brak wniosków")).toBeVisible();
    expect(await fits()).toBeLessThanOrEqual(width);
  });
}

test("Bramka pozwala wyjść bez potwierdzania wieku przy szerokości 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/draws/history");
  const gate = page.getByRole("alertdialog", { name: "Weryfikacja wieku" });
  await expect(gate.getByRole("link", { name: "Przeczytaj regulamin" })).toHaveAttribute("href", "/terms");
  expect(await gate.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await gate.getByRole("link", { name: "Wróć do panelu" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(await page.evaluate(() => localStorage.getItem("predikta.age_gate.draws"))).toBeNull();
  await page.goto("/draws/history");
  await expect(gate).toBeVisible();
});

test("Historia przechowuje filtry w adresie, oddziela zgody i pozwala wrócić", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const game = "00000000-0000-4000-8000-000000000001";
  const queries: URLSearchParams[] = [];
  await page.route("**/rest/v1/draw_results?*", async (route) => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    const rows = [123, 124].map((number) => ({
      id: String(number),
      draw_system_id: number,
      game_id: game,
      draw_games: { name: "Gra testowa" },
      draw_date: "2026-03-29T18:00:00Z",
      main_numbers: [1, 2, 3, 4, 5, 6],
      special_numbers: [],
      draw_result_tiers: [],
    }));
    const filter = query.get("draw_system_id");
    await route.fulfill({ json: rows.filter((row) => !filter || filter === "eq." + row.draw_system_id) });
  });
  await page.goto("/draws/history?game_id=" + game);
  await page.getByRole("button", { name: /Mam ukończone/ }).click();
  const first = page.getByRole("button", { name: /Gra testowa #123/ });
  await first.click();
  const consent = page.getByRole("checkbox", { name: /Zgadzam się na wysłanie/ });
  await consent.check();
  await expect(page.getByRole("button", { name: "Wyjaśnij AI" })).toBeEnabled();
  await first.click();
  await page.getByRole("button", { name: /Gra testowa #124/ }).click();
  await expect(consent).not.toBeChecked();
  await page.getByLabel("Numer losowania").fill("123");
  await page.getByLabel("Data od").fill("2026-03-29");
  await page.getByLabel("Data do").fill("2026-03-29");
  await page.getByRole("button", { name: "Szukaj", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  expect(queries.at(-1)?.get("game_id")).toBe("eq." + game);
  expect(queries.at(-1)?.getAll("draw_date")).toEqual(["gte.2026-03-28T23:00:00.000Z", "lt.2026-03-29T22:00:00.000Z"]);
  await page.reload();
  await expect(first).toBeVisible();
  await expect(page.getByLabel("Numer losowania")).toHaveValue("123");
  await page.getByRole("button", { name: "Wyczyść filtry" }).click();
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.goBack();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByLabel("Numer losowania")).toHaveValue("123");
});

test("Porównanie liczb z panelu działa klawiaturą i zachowuje wybór po odświeżeniu", async ({ page }) => {
  const id = "00000000-0000-4000-8000-000000000001";
  const frequencies = [
    { number: 7, count: 10 },
    { number: 8, count: 6 },
  ];
  await page.setViewportSize({ width: 360, height: 820 });
  await page.route("**/rest/v1/draw_stats_snapshots?*", (route) =>
    route.fulfill({
      json: [
        {
          game_id: id,
          total_draws: 42,
          frequency_main: frequencies,
          hot_numbers: frequencies,
          cold_numbers: [],
          frequency_special: [],
          computed_at: "2026-10-12T12:30:00Z",
        },
      ],
    }),
  );
  await page.goto("/draws?game_id=" + id);
  await page.getByRole("button", { name: /Mam ukończone/ }).click();
  await page.getByRole("link", { name: /Porównaj liczbę 7/ }).click();
  const seven = page.getByRole("button", { name: /Liczba 7,/ });
  await expect(seven).toHaveAttribute("aria-pressed", "true");
  await seven.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(page.getByText("Różnica wystąpień 4")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Różnica wystąpień 4")).toBeVisible();
  await page.getByRole("button", { name: "Wyczyść wybór" }).click();
  await expect(seven).toHaveAttribute("aria-pressed", "false");
  await expect(page).not.toHaveURL(/compare=/);
  expect(await page.locator("html").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("Moje gry zapisują polską datę i kwotę zero, a wszystkie gry pokazują wpisy", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 820 });
  const entries: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/user_draw_journal?*", async (route) => {
    if (route.request().method() === "POST") {
      const row = { ...route.request().postDataJSON(), id: "own-test" };
      entries.push(row);
      return route.fulfill({ json: row });
    }
    return route.fulfill({ json: entries });
  });
  await page.goto("/draws/plays");
  await page.getByRole("button", { name: /Mam ukończone/ }).click();
  await page.getByRole("button", { name: "Dodaj grę" }).click();
  await page.getByLabel("Gra", { exact: true }).selectOption({ label: "Gra testowa" });
  await page.getByLabel(/^Tytuł/).fill("Mój wpis");
  await page.getByLabel(/^Liczby/).fill("1,2,3,4,5,6");
  await page.getByLabel("Data gry").fill("2026-07-01");
  await page.getByLabel(/^Wygrana/).fill("0");
  await page.getByLabel(/^Status$/).selectOption("checked");
  await page.getByRole("button", { name: "Zapisz grę" }).click();
  await expect(page.getByText("Mój wpis", { exact: true })).toBeVisible();
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({ play_date: "2026-06-30T22:00:00.000Z", win_amount: 0 });
  await expect(page.getByText("01.07.2026")).toBeVisible();
  await expect(page.getByLabel("Filtruj według gry")).toHaveValue("");
  expect(await page.locator("html").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

for (const timezoneId of ["Europe/Warsaw", "America/Los_Angeles"]) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId });
    test("Dzień losowania w historii, szczegółach i laboratorium", async ({ page, baseURL }) => {
      const dates = [
        ["2026-03-28T23:30:00Z", "29.03.2026"],
        ["2026-03-29T00:59:59Z", "29.03.2026"],
        ["2026-03-29T01:00:00Z", "29.03.2026"],
        ["2026-10-25T00:59:59Z", "25.10.2026"],
        ["2026-10-25T01:00:00Z", "25.10.2026"],
        ["2026-01-03", "03.01.2026"],
      ];
      const game = "00000000-0000-4000-8000-000000000001";
      const json = dates.map(([draw_date], i) => ({
        id: game.slice(0, -1) + (i + 2),
        game_id: game,
        draw_date,
        draw_system_id: 123 + i,
        main_numbers: [1, 2, 3, 4, 5, 6],
        special_numbers: [],
      }));
      for (const table of ["draw_results", "qualified_draw_results"])
        await page.route(baseURL + "/rest/v1/" + table + "?*", (route) =>
          route.fulfill({ json, headers: { "content-range": "0-5/6" } }),
        );
      await page.goto("/draws/history?game_id=" + game);
      await page.getByRole("button", { name: /Mam ukończone/ }).click();
      for (const [stamp, day] of dates)
        await expect(page.locator('time[datetime="' + stamp + '"]').first()).toContainText(day);
      await page.goto("/draws/games/" + game);
      for (const [i, [, day]] of dates.entries())
        await expect(
          page
            .getByText("#" + (123 + i), { exact: true })
            .first()
            .locator(".."),
        ).toContainText(day);
      await page.goto("/draws/analytics-lab");
      await page.getByRole("button", { name: "Gra testowa", exact: true }).click();
      await page.getByRole("tab", { name: "Podobieństwo" }).click();
      for (const [i, [, day]] of dates.entries())
        await expect(page.locator("#reference-draw option").nth(i)).toHaveText("#" + (123 + i) + " – " + day);
      await expect(page.locator("span.font-mono").filter({ hasText: "#124 – 29.03.2026" })).toBeVisible();
    });
  });
}
