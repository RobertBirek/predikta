import type { AiProviderType, AiProviderPricing } from "./types";
export const presets: [string, AiProviderType, string][] = [
  ["OpenAI", "openai_native", "https://api.openai.com"],
  ["Anthropic", "anthropic_native", "https://api.anthropic.com"],
  ["Google Gemini", "google_native", "https://generativelanguage.googleapis.com"],
  ["Azure OpenAI", "azure_openai", ""],
  ["OpenRouter", "openai_compatible", "https://openrouter.ai/api"],
  ["DeepSeek", "openai_compatible", "https://api.deepseek.com"],
  ["Groq", "openai_compatible", "https://api.groq.com/openai"],
  ["Mistral AI", "openai_compatible", "https://api.mistral.ai"],
  ["xAI (Grok)", "openai_compatible", "https://api.x.ai"],
  ["Ollama", "local_runtime", ""],
];
export const scopes: Record<string, string> = {
  all: "Wszystkie rozmowy",
  strategy_report: "Statystyki kuponów (DeepSeek)",
  period_report: "Raporty losowań",
  result: "Wyjaśnienia wyników",
  generated_set: "Wyjaśnienia kuponów",
  dream_numbers: "Analiza snów",
};
export function estimate(prices: AiProviderPricing[], model: string, input: number, output: number) {
  const rows = prices.filter((p) => p.model_id === model && !p.valid_to);
  const a = rows.find((p) => p.unit_type === "input_token"),
    b = rows.find((p) => p.unit_type === "output_token");
  if (
    !a ||
    !b ||
    a.currency !== b.currency ||
    ![a.price, b.price, input, output].every((x) => Number.isFinite(x) && x >= 0)
  )
    return null;
  return { amount: (input * a.price + output * b.price) / 1e6, currency: a.currency };
}
