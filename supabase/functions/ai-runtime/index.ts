import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";
import { corsPreflight, jsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient } from "../_shared/supabaseAdmin.ts";
import { AuthError, requireAuthenticatedUser } from "../_shared/auth.ts";

const MODEL_CATEGORIES = [
  "chat", "embedding", "search", "rerank", "voice_tts", "voice_stt", "image", "vision",
] as const;

const messageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().min(1),
});

const invokeSchema = z.object({
  action: z.literal("invoke"),
  category: z.enum(MODEL_CATEGORIES),
  input: z.string().min(1).optional(),
  messages: z.array(messageSchema).min(1).optional(),
  params: z.record(z.unknown()).optional().default({}),
  idempotency_key: z.string().max(200).optional(),
  metadata: z.record(z.unknown()).optional().default({}),
}).refine((value) => value.input || value.messages, {
  message: "input albo messages jest wymagane",
  path: ["input"],
});

type ServiceClient = ReturnType<typeof createServiceClient>;

type ActiveModel = {
  registered_model_id: string;
  provider_id: string;
  model_id: string;
  display_name: string;
  priority: number;
  params: Record<string, unknown>;
};

type ProviderRuntime = {
  id: string;
  name: string;
  provider_type: string;
  base_url: string | null;
  default_currency: string;
  is_enabled: boolean;
  status: string;
  config: Record<string, unknown>;
};

async function requirePermission(serviceClient: ServiceClient, userId: string, permission: string): Promise<void> {
  const { data, error } = await serviceClient.rpc("has_permission" as never, {
    _user_id: userId,
    _permission: permission,
  } as never);
  if (error || !data) throw new AuthError("Forbidden — brak uprawnienia: " + permission, 403);
}

function normalizeApiBase(base: string): string {
  return base.replace(/\/+$/, "").replace(/\/v1(beta)?$/i, "");
}

function providerNeedsSecret(providerType: string): boolean {
  return !["local_runtime", "custom"].includes(providerType);
}

async function getBudgetState(serviceClient: ServiceClient, providerId: string): Promise<{
  budgetPln: number;
  usedPln: number;
  hardLimit: boolean;
}> {
  const [budgetRes, usageRes] = await Promise.all([
    serviceClient
      .from("ai_provider_budgets")
      .select("budget_amount_pln, hard_limit_enabled")
      .eq("provider_id", providerId)
      .eq("period", "monthly")
      .maybeSingle(),
    serviceClient
      .from("ai_provider_usage_totals")
      .select("cost_pln")
      .eq("provider_id", providerId)
      .maybeSingle(),
  ]);

  return {
    budgetPln: Number(budgetRes.data?.budget_amount_pln ?? 0),
    usedPln: Number(usageRes.data?.cost_pln ?? 0),
    hardLimit: Boolean(budgetRes.data?.hard_limit_enabled),
  };
}

async function invokeOpenAiCompatible(args: {
  provider: ProviderRuntime;
  apiKey: string | null;
  modelId: string;
  messages: Array<{ role: string; content: string }>;
  params: Record<string, unknown>;
}): Promise<{ output: string; usage: { input_tokens: number; output_tokens: number; requests: number } }> {
  const defaultBase = args.provider.provider_type === "openai_native"
    ? "https://api.openai.com"
    : args.provider.base_url;
  if (!defaultBase) throw new Error("missing_base_url");

  const base = normalizeApiBase(defaultBase);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (args.apiKey) headers.Authorization = `Bearer ${args.apiKey}`;

  const res = await fetch(`${base}/v1/chat/completions`, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      model: args.modelId,
      messages: args.messages,
      ...args.params,
    }),
  });

  const body = await res.json().catch(() => ({})) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(body.error?.message ?? `HTTP ${res.status}: ${res.statusText}`);
  }

  return {
    output: body.choices?.[0]?.message?.content ?? "",
    usage: {
      input_tokens: Number(body.usage?.prompt_tokens ?? 0),
      output_tokens: Number(body.usage?.completion_tokens ?? 0),
      requests: 1,
    },
  };
}

async function recordUsage(serviceClient: ServiceClient, args: {
  providerId: string;
  modelId: string;
  category: string;
  usage: { input_tokens: number; output_tokens: number; requests: number };
  externalRef?: string;
}): Promise<string | null> {
  const { data, error } = await serviceClient.rpc("record_ai_model_usage" as never, {
    p_provider_id: args.providerId,
    p_model_id: args.modelId,
    p_category: args.category,
    p_input_tokens: args.usage.input_tokens,
    p_output_tokens: args.usage.output_tokens,
    p_cached_input_tokens: 0,
    p_requests: args.usage.requests,
    p_credits_used: 0,
    p_cost_native: null,
    p_currency: null,
    p_source: "ingestion",
    p_external_ref: args.externalRef ?? null,
    p_occurred_at: new Date().toISOString(),
  } as never);
  if (error) throw new Error(error.message);
  return data as unknown as string | null;
}

async function handleInvoke(serviceClient: ServiceClient, userId: string, input: z.infer<typeof invokeSchema>) {
  await requirePermission(serviceClient, userId, "ai.runtime.invoke");

  const { data: activeModels, error: modelsError } = await serviceClient.rpc("get_active_models" as never, {
    p_category: input.category,
  } as never);
  if (modelsError) return jsonResponse({ error: modelsError.message }, 500);

  const models = (activeModels ?? []) as ActiveModel[];
  if (models.length === 0) {
    return jsonResponse({ error: "Brak aktywnego modelu dla sekcji", error_code: "no_active_model" }, 404);
  }

  const messages = input.messages ?? [{ role: "user", content: input.input ?? "" }];
  const trace: Array<Record<string, unknown>> = [];

  for (const model of models) {
    const { data: provider } = await serviceClient
      .from("ai_providers")
      .select("id, name, provider_type, base_url, default_currency, is_enabled, status, config")
      .eq("id", model.provider_id)
      .maybeSingle();

    if (!provider?.is_enabled) {
      trace.push({ provider_id: model.provider_id, model_id: model.model_id, skipped: "provider_disabled" });
      continue;
    }

    const budget = await getBudgetState(serviceClient, model.provider_id);
    if (budget.hardLimit && budget.budgetPln > 0 && budget.usedPln >= budget.budgetPln) {
      await serviceClient.from("ai_providers").update({ status: "quota_exceeded" }).eq("id", model.provider_id);
      trace.push({ provider_id: model.provider_id, model_id: model.model_id, skipped: "quota_exceeded", budget });
      continue;
    }

    const providerRuntime = provider as ProviderRuntime;
    const { data: apiKeyResult } = await serviceClient.rpc("get_ai_provider_api_key_for_runtime" as never, {
      p_provider_id: model.provider_id,
    } as never);
    const apiKey = (apiKeyResult as string | null) ?? null;
    if (providerNeedsSecret(providerRuntime.provider_type) && !apiKey) {
      trace.push({ provider_id: model.provider_id, model_id: model.model_id, skipped: "secret_missing" });
      continue;
    }

    try {
      if (!["openai_native", "openai_compatible", "local_runtime", "custom"].includes(providerRuntime.provider_type)) {
        throw new Error(`unsupported_runtime_provider:${providerRuntime.provider_type}`);
      }
      const result = await invokeOpenAiCompatible({
        provider: providerRuntime,
        apiKey,
        modelId: model.model_id,
        messages,
        params: { ...model.params, ...input.params },
      });
      const usageId = await recordUsage(serviceClient, {
        providerId: model.provider_id,
        modelId: model.model_id,
        category: input.category,
        usage: result.usage,
        externalRef: input.idempotency_key,
      });
      await serviceClient.from("ai_providers").update({ status: "connected" }).eq("id", model.provider_id);
      return jsonResponse({
        success: true,
        output: result.output,
        provider_id: model.provider_id,
        model_id: model.model_id,
        registered_model_id: model.registered_model_id,
        usage: result.usage,
        usage_id: usageId,
        trace,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      trace.push({ provider_id: model.provider_id, model_id: model.model_id, error: message });
      await serviceClient.from("ai_providers").update({ status: "degraded", last_connection_error: message }).eq("id", model.provider_id);
    }
  }

  return jsonResponse({ success: false, error: "Wszystkie modele fallback zawiodły", error_code: "all_models_failed", trace }, 502);
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return corsPreflight();

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "Unauthorized" }, 401);

    const callerClient = createCallerClient(authHeader);
    const serviceClient = createServiceClient();
    const { id: userId } = await requireAuthenticatedUser(callerClient);

    const body = await req.json();
    const parsed = invokeSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ error: "Walidacja nieudana", details: parsed.error.issues }, 400);
    }

    return handleInvoke(serviceClient, userId, parsed.data);
  } catch (err) {
    if (err instanceof AuthError) return jsonResponse({ error: err.message }, err.status);
    const message = err instanceof Error ? err.message : "Wewnętrzny błąd serwera";
    return jsonResponse({ error: message }, 500);
  }
});
