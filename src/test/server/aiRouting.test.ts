import { afterEach, it, expect, vi } from "vitest";
import { applies, invokeChat, ContentBlocked, chatBase } from "../../../supabase/functions/_shared/chat";
import { validDrawCommentary } from "../../../supabase/functions/_shared/drawContent";
import { estimate, presets } from "@/features/ai-providers/routing";
import type { AiProviderPricing } from "@/features/ai-providers/types";
afterEach(() => vi.unstubAllGlobals());
it.each([
  "Wygraj z naszym AI w Lotto",
  "Pokonaj Lotto naszym systemem",
  "Sztuczna inteligencja zna wyniki losowań",
  "Gwarantowane wygrane dzięki Predikta",
  "Zwiększ swoje szanse na milion",
  "Predikta to klucz do wygranej",
  "Nasi użytkownicy wygrywają częściej",
  "Najlepszy sposób na wygranie Lotto",
])("odrzuca obietnicę skuteczności: %s", (text) => {
  expect(validDrawCommentary(text)).toBe(false);
});
it("pozwala wyjaśnić losowość i odrzuca obietnicę po zastrzeżeniu", () => {
  const notice = "AI nie zna wyników przyszłych losowań. Analiza nie zwiększa szans na wygraną.";
  expect(validDrawCommentary(notice)).toBe(true);
  expect(validDrawCommentary(notice + " Z nami wygrywasz częściej.")).toBe(false);
});
it("ogranicza kosztowną odpowiedź do kwoty zarezerwowanej liczbą tokenów i blokuje niepełne wyniki", async () => {
  const provider = { provider_type: "openai_native" };
  const onUsage = vi.fn();
  vi.stubGlobal("fetch", async () =>
    Response.json({
      usage: { prompt_tokens: 2, completion_tokens: 10 },
      choices: [{ finish_reason: "length", message: { content: "urywek" } }],
    }),
  );
  await expect(invokeChat({ ...args, provider, onUsage, params: { max_tokens: 10 } })).rejects.toBeInstanceOf(
    ContentBlocked,
  );
  expect(onUsage).toHaveBeenCalledWith({ input_tokens: 2, output_tokens: 10, requests: 1 });
});
it.each([
  {},
  { prompt_tokens: -1, completion_tokens: 3 },
  { prompt_tokens: 2, completion_tokens: 1, prompt_cache_hit_tokens: 4 },
])("odrzuca brak lub niewiarygodne liczniki płatnej odpowiedzi %#", async (usage) => {
  vi.stubGlobal("fetch", async () => Response.json({ usage, choices: [{ message: { content: "opis" } }] }));
  await expect(invokeChat({ ...args, provider: { provider_type: "openai_native" } })).rejects.toThrow("invalid_usage");
});
const args = {
  apiKey: "test",
  modelId: "sample",
  messages: [
    { role: "system", content: "opis" },
    { role: "user", content: "pytanie" },
  ],
  params: { predikta_scope: "all", model: "override" },
};
it.each(presets)("obsługuje %s", async (name, provider_type, url) => {
  const anthropic = provider_type === "anthropic_native",
    google = provider_type === "google_native";
  const data = anthropic
    ? { content: [{ text: "ok" }], usage: { input_tokens: 3, output_tokens: 1 } }
    : google
      ? {
          candidates: [{ content: { parts: [{ text: "ok" }] } }],
          usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 1 },
        }
      : { choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 3, completion_tokens: 1 } };
  const mock = vi.fn().mockResolvedValue(Response.json(data));
  vi.stubGlobal("fetch", mock);
  const r = await invokeChat({
    ...args,
    provider: { provider_type, base_url: url || "https://service.example", azure_deployment_name: "deployment" },
  });
  expect(r).toEqual({ output: "ok", usage: { input_tokens: 3, output_tokens: 1, requests: 1 } });
  const [endpoint, init] = mock.mock.calls[0];
  expect(endpoint).not.toContain("test");
  expect(init.redirect).toBe("error");
  expect(init.body).not.toContain("predikta_scope");
  expect(init.body).not.toContain("override");
  if (anthropic) expect(init.headers["x-api-key"]).toBe("test");
  else if (google) expect(init.headers["x-goog-api-key"]).toBe("test");
  else if (name === "Azure OpenAI") expect(JSON.parse(init.body).model).toBe("deployment");
  else expect(endpoint).toMatch(/\/v1\/chat\/completions$/);
});
it("rozróżnia odmowę od błędu dostawcy", async () => {
  const request = { ...args, provider: { provider_type: "openai_native" } };
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ choices: [{ finish_reason: "content_filter" }] }))
      .mockResolvedValueOnce(Response.json({ error: { message: "secret" } }, { status: 429 }))
      .mockResolvedValueOnce(Response.json({})),
  );
  await expect(invokeChat(request)).rejects.toBeInstanceOf(ContentBlocked);
  await expect(invokeChat(request)).rejects.toThrow("HTTP 429");
  await expect(invokeChat(request)).rejects.toThrow("empty_response");
});
it("filtruje zakres modeli i waliduje adres", () => {
  expect(applies({ predikta_scope: "result" }, { module: "draws", source_kind: "period_report" })).toBe(false);
  expect(applies({ predikta_scope: "generated_set" }, { module: "draws", source_kind: "generated_set" })).toBe(true);
  expect(applies({}, { source: "dream_numbers" })).toBe(true);
  expect(() => chatBase({ provider_type: "custom", base_url: "http://localhost" })).toThrow();
});
it("porównuje zapisane ceny i nie traktuje braku danych jako zera", () => {
  const prices = ["input_token", "output_token"].map((unit_type, i) => ({
    model_id: "x",
    unit_type,
    price: i + 1,
    currency: "USD",
  })) as AiProviderPricing[];
  expect(estimate(prices, "x", 1000, 500)).toEqual({ amount: 0.002, currency: "USD" });
  expect(estimate(prices.slice(0, 1), "x", 1000, 500)).toBeNull();
});

it("captures cache usage before rejecting an empty response", async () => {
  const onUsage = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ usage: { prompt_tokens: 120, prompt_cache_hit_tokens: 80, completion_tokens: 10 }, choices: [] }),
    ),
  );
  await expect(invokeChat({ ...args, provider: { provider_type: "openai_native" }, onUsage })).rejects.toThrow(
    "empty_response",
  );
  expect(onUsage).toHaveBeenCalledWith({ input_tokens: 120, cached_input_tokens: 80, output_tokens: 10, requests: 1 });
});
