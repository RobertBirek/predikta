import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { isIntegrationAvailable, createAnonClient, runTeardowns, resetFixtureState } from "./supabaseFixture";

beforeAll(() => {
  resetFixtureState();
});

afterAll(async () => {
  await runTeardowns();
});

const itWhenIntegration = isIntegrationAvailable() ? it : it.skip;

describe("RLS landing/public tables", () => {
  const anon = createAnonClient();
  itWhenIntegration("PostgREST łączy zakwalifikowane wyniki z grą, weryfikacją i kwotami", async () => {
    const { error, data } = await anon
      .from("qualified_draw_results")
      .select("id,draw_result_reviews(reason),draw_games(name),draw_result_tiers(prize_amount)")
      .range(0, 0);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  for (const table of [
    "contact_submissions",
    "newsletter_subscribers",
    "custom_form_submissions",
    "page_analytics",
    "section_analytics",
  ]) {
    itWhenIntegration(`anon cannot SELECT from ${table}`, async () => {
      const { data, error } = await anon.from(table).select("*").limit(1);
      expect(data).toBeNull();
      expect(error?.code).toBe("42501");
    });
  }

  itWhenIntegration("anon cannot SELECT from admin_notifications", async () => {
    const { data, error } = await anon.from("admin_notifications").select("*").limit(1);

    expect(data).toBeNull();
    expect(error?.code).toBe("42501");
  });

  itWhenIntegration("anon cannot SELECT from webhook_automations", async () => {
    const { data, error } = await anon.from("webhook_automations").select("*").limit(1);

    expect(data).toBeNull();
    expect(error?.code).toBe("42501");
  });

  itWhenIntegration("anon cannot SELECT from webhook_automation_logs", async () => {
    const { data, error } = await anon.from("webhook_automation_logs").select("*").limit(1);

    expect(data).toBeNull();
    expect(error?.code).toBe("42501");
  });
});
