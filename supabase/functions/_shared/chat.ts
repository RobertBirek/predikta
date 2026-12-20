type Msg = { role: string; content: string };
type Config = { provider_type: string; base_url?: string | null; azure_deployment_name?: string | null };
const defaults: Record<string, string> = {
  openai_native: "https://api.openai.com",
  google_native: "https://generativelanguage.googleapis.com",
  anthropic_native: "https://api.anthropic.com",
};
export function chatBase(p: Config) {
  const url = new URL(p.base_url || defaults[p.provider_type] || "");
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.hostname.includes(".") ||
    /^(?:\d+\.){3}\d+$|\.(?:local|internal|localhost)\.?$/i.test(url.hostname)
  )
    throw Error("invalid_provider_url");
  const base = url.href.replace(/\/+$/, "").replace(/\/v1(beta)?$/i, "");
  return p.provider_type === "azure_openai" ? base.replace(/\/openai$/i, "") : base;
}
export function strategyDestination(provider: Config) {
  try {
    return provider.provider_type === "openai_compatible" && chatBase(provider) === "https://api.deepseek.com";
  } catch {
    return false;
  }
}
export function applies(params: Record<string, unknown> | null, metadata: Record<string, unknown>) {
  const scope = params?.predikta_scope;
  if (!scope || scope === "all") return true;
  const feature = metadata.module === "draws" ? metadata.source_kind : metadata.source;
  return scope === feature;
}
export function outputLimit(params: Record<string, unknown>) {
  const max = Math.min(
    8192,
    Math.max(1, Number(params.max_tokens ?? params.max_output_tokens ?? params.max_completion_tokens) || 1024),
  );
  return Math.floor(max);
}
export type TokenUsage = {
  input_tokens: number;
  output_tokens: number;
  cached_input_tokens?: number;
  requests: number;
};
export class ContentBlocked extends Error {}
export async function invokeChat(args: {
  provider: Config;
  apiKey: string | null;
  modelId: string;
  messages: Msg[];
  params: Record<string, unknown>;
  onUsage?: (usage: TokenUsage) => void;
}) {
  const { provider, modelId, messages, params } = args;
  const base = chatBase(provider),
    key = args.apiKey ?? "";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n");
  const turns = messages.filter((m) => m.role !== "system");
  const max = outputLimit(params);
  const temp = typeof params.temperature === "number" ? params.temperature : undefined;
  let path = "/v1/chat/completions",
    data: Record<string, unknown>;
  const kind = provider.provider_type;
  if (kind === "anthropic_native") {
    path = "/v1/messages";
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
    data = { model: modelId, system, messages: turns, temperature: temp, max_tokens: max };
  } else if (kind === "google_native") {
    headers["x-goog-api-key"] = key;
    path = "/v1beta/models/" + encodeURIComponent(modelId.replace(/^models\//, "")) + ":generateContent";
    data = {
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents: turns.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { temperature: temp, maxOutputTokens: max },
    };
  } else {
    const azure = kind === "azure_openai";
    if (azure) {
      path = "/openai/v1/chat/completions";
      headers["api-key"] = key;
    } else if (key) headers.Authorization = "Bearer " + key;
    const model = azure ? provider.azure_deployment_name || modelId : modelId;
    const native = azure || kind === "openai_native";
    data = {
      model,
      messages,
      [native ? "max_completion_tokens" : "max_tokens"]: max,
      temperature: native && /^(gpt-5|o\d)/.test(modelId) ? undefined : temp,
    };
    for (const k of [
      "top_p",
      "frequency_penalty",
      "presence_penalty",
      "stop",
      "seed",
      "response_format",
      "reasoning_effort",
    ])
      if (params[k] != null) data[k] = params[k];
  }
  const res = await fetch(base + path, {
    method: "POST",
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify(data),
  });
  const body = await res.json().catch(() => null);
  const raw = body?.usage ?? body?.usageMetadata ?? {};
  const cached =
    raw.prompt_cache_hit_tokens ??
    raw.prompt_tokens_details?.cached_tokens ??
    raw.cachedContentTokenCount ??
    raw.cache_read_input_tokens ??
    0;
  const input = raw.input_tokens ?? raw.prompt_tokens ?? raw.promptTokenCount;
  const created = kind === "anthropic_native" ? (raw.cache_creation_input_tokens ?? 0) : 0;
  const outputCount = raw.output_tokens ?? raw.completion_tokens ?? raw.candidatesTokenCount;
  const thoughts = kind === "google_native" ? (raw.thoughtsTokenCount ?? 0) : 0;
  const usage: TokenUsage = {
    input_tokens: input + (kind === "anthropic_native" ? cached + created : 0),
    output_tokens: outputCount + thoughts,
    ...(cached > 0 ? { cached_input_tokens: cached } : {}),
    requests: 1,
  };
  const validUsage =
    [input, created, cached, outputCount, thoughts, usage.input_tokens, usage.output_tokens].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) &&
    cached <= usage.input_tokens &&
    usage.input_tokens > 0 &&
    usage.output_tokens > 0;
  if (validUsage) args.onUsage?.(usage);
  const candidate = body?.candidates?.[0],
    choice = body?.choices?.[0];
  if (
    body?.promptFeedback?.blockReason ||
    ["SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "RECITATION", "SPII", "MAX_TOKENS"].includes(
      candidate?.finishReason,
    ) ||
    choice?.message?.refusal ||
    ["content_filter", "length"].includes(choice?.finish_reason) ||
    ["refusal", "max_tokens"].includes(body?.stop_reason) ||
    body?.error?.code === "content_filter"
  )
    throw new ContentBlocked();
  if (!res.ok) throw Error("HTTP " + res.status);
  const parts = kind === "google_native" ? candidate?.content?.parts : body?.content;
  const output = Array.isArray(parts)
    ? parts
        .filter((p) => !p.thought && typeof p.text === "string")
        .map((p) => p.text)
        .join("\n")
    : choice?.message?.content;
  if (typeof output !== "string" || !output.trim()) throw Error("empty_response");
  if (!validUsage) throw Error("invalid_usage");
  return { output: output.trim(), usage };
}
