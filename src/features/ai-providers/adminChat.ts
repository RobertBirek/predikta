import { invokeAiRuntime } from "@/lib/aiProvidersApi";
import { requestId } from "@/lib/requestId";

export async function adminChat(source: "seo" | "section" | "translation", input: string, consent: boolean) {
  if (!consent) throw new Error("Potwierdź zgodę na przekazanie treści do AI.");
  const result = await invokeAiRuntime({
    category: "chat",
    input,
    consent_given: consent,
    idempotency_key: requestId(),
    metadata: { source },
    params: { max_tokens: 2048 },
  });
  if (!result.success || !result.output?.trim()) throw new Error(result.error || "Model nie zwrócił treści.");
  return result.output.trim();
}

export function textFields(schema: Record<string, { type: string }>) {
  return Object.keys(schema).filter(
    (k) =>
      ["text", "textarea"].includes(schema[k].type) &&
      /^(title|headline|subheadline|description|buttonText|ctaText|secondaryCtaText|placeholder|endText)$/.test(k),
  );
}

export function parseFields(output: string, keys: string[]): Record<string, string> {
  const invalid = new Error("Nieprawidłowa odpowiedź AI. Zachowano dotychczasową treść.");
  let data;
  try {
    data = JSON.parse(output.replace(/^```(?:json)?\s*/i, "").replace(/```$/, ""));
  } catch {
    throw invalid;
  }
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    !keys.length ||
    Object.keys(data).length !== keys.length ||
    keys.some(
      (k) =>
        !Object.prototype.hasOwnProperty.call(data, k) ||
        typeof data[k] !== "string" ||
        !data[k].trim() ||
        /<[^>]+>/.test(data[k]),
    )
  )
    throw invalid;
  return data;
}
