import { dailyMessages, type Snapshot } from "../_shared/labDaily.ts";
import { validDrawCommentary } from "../_shared/drawContent.ts";
import {
  invokeChat,
  strategyDestination,
  applies,
  ContentBlocked,
  outputLimit,
  type TokenUsage,
} from "../_shared/chat.ts";
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";
import { corsPreflight, jsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient } from "../_shared/supabaseAdmin.ts";
import { AuthError, requireAuthenticatedUser } from "../_shared/auth.ts";

const MODEL_CATEGORIES = [
  "chat",
  "embedding",
  "search",
  "rerank",
  "voice_tts",
  "voice_stt",
  "image",
  "vision",
] as const;

const messageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().min(1).max(65536),
});

const invokeSchema = z
  .object({
    action: z.literal("invoke"),
    category: z.enum(MODEL_CATEGORIES),
    input: z.string().min(1).max(65536).optional(),
    messages: z.array(messageSchema).min(1).max(64).optional(),
    params: z.record(z.unknown()).optional().default({}),
    consent_given: z.boolean().optional(),
    idempotency_key: z.string().trim().min(1).max(200).optional(),
    metadata: z.record(z.unknown()).optional().default({}),
  })
  .refine((value) => value.input || value.messages, {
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
  azure_deployment_name: string | null;
};

async function requirePermission(serviceClient: ServiceClient, userId: string, permission: string): Promise<void> {
  const { data, error } = await serviceClient.rpc(
    "has_permission" as never,
    {
      _user_id: userId,
      _permission: permission,
    } as never,
  );
  if (error || !data) throw new AuthError("Forbidden — brak uprawnienia: " + permission, 403);
}

function providerNeedsSecret(providerType: string): boolean {
  return !["local_runtime", "custom"].includes(providerType);
}

async function getBudgetState(
  serviceClient: ServiceClient,
  providerId: string,
): Promise<{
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
    serviceClient.from("ai_monthly_provider_cost").select("cost_pln").eq("provider_id", providerId).maybeSingle(),
  ]);

  if (budgetRes.error || usageRes.error) throw Error("budget_unavailable");
  return {
    budgetPln: Number(budgetRes.data?.budget_amount_pln ?? 0),
    usedPln: Number(usageRes.data?.cost_pln ?? 0),
    hardLimit: Boolean(budgetRes.data?.hard_limit_enabled),
  };
}

const features = new Set([
  "result",
  "generated_set",
  "period_report",
  "strategy_report",
  "dream_numbers",
  "seo",
  "section",
  "translation",
]);
async function handleInvoke(serviceClient: ServiceClient, userId: string | null, input: z.infer<typeof invokeSchema>) {
  const daily = userId === null;
  if (!daily) {
    await requirePermission(serviceClient, userId, "ai.runtime.invoke");
    const profile = await serviceClient
      .from("profiles")
      .select("account_status,deleted_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (profile.error || profile.data?.account_status !== "active" || profile.data.deleted_at !== null)
      throw new AuthError("Brak aktywnego profilu.", 403);
    if (input.consent_given !== true)
      return jsonResponse({ error: "Wymagana jest zgoda na wysłanie danych do AI." }, 400);
  }
  if (new TextEncoder().encode(JSON.stringify(input)).length > 131072)
    return jsonResponse({ error: "Zbyt duże żądanie AI." }, 413);

  const { data: limits, error: limitError } = await serviceClient.rpc(
    "claim_rate_limit" as never,
    {
      _bucket: "ai.chat",
      _key: userId ?? "lab_daily",
      _window_seconds: 60,
      _max_requests: 12,
    } as never,
  );
  if (limitError || !Array.isArray(limits) || !limits.length) throw Error("rate_limit_unavailable");
  if (!(limits[0] as { allowed: boolean }).allowed)
    return jsonResponse({ error: "Limit zapytań AI. Spróbuj za minutę." }, 429);
  const { data: activeModels, error: modelsError } = await serviceClient.rpc(
    "get_active_models" as never,
    {
      p_category: input.category,
    } as never,
  );
  if (modelsError) return jsonResponse({ error: "Nie udało się odczytać dostępnych modeli." }, 500);

  const models = ((activeModels ?? []) as ActiveModel[]).filter((m) => applies(m.params, input.metadata));
  if (daily) {
    const order = ["deepseek-v4-pro", "deepseek-flash"];
    const chosen = order.flatMap((id) => models.filter((m) => m.model_id === id).slice(0, 1));
    models.splice(0, models.length, ...chosen);
  }
  if (models.length === 0) {
    return jsonResponse({ error: "Brak aktywnego modelu dla sekcji", error_code: "no_active_model" }, 404);
  }

  if (!daily && input.idempotency_key) {
    const claim = await serviceClient.rpc("claim_ai_request", { p_user: userId, p_key: input.idempotency_key });
    if (claim.error || typeof claim.data !== "boolean") throw Error("claim_failed");
    if (!claim.data)
      return jsonResponse({ error: "To żądanie AI już przyjęto.", error_code: "duplicate_request" }, 409);
  }
  const messages = input.messages ?? [{ role: "user", content: input.input ?? "" }];
  const trace: Array<Record<string, unknown>> = [];

  const source = String(input.metadata.module === "draws" ? input.metadata.source_kind : input.metadata.source);
  const feature = features.has(source) ? source : "other";
  for (const model of models) {
    const { data: provider } = await serviceClient
      .from("ai_providers")
      .select("id, name, provider_type, base_url, azure_deployment_name, default_currency, is_enabled, status")
      .eq("id", model.provider_id)
      .maybeSingle();

    if (!provider?.is_enabled) {
      trace.push({ provider_id: model.provider_id, model_id: model.model_id, skipped: "provider_disabled" });
      continue;
    }

    if (feature === "strategy_report" && !strategyDestination(provider as ProviderRuntime)) continue;
    const budget = await getBudgetState(serviceClient, model.provider_id);
    if (budget.hardLimit && budget.budgetPln > 0 && budget.usedPln >= budget.budgetPln) {
      await serviceClient.from("ai_providers").update({ status: "quota_exceeded" }).eq("id", model.provider_id);
      trace.push({ provider_id: model.provider_id, model_id: model.model_id, skipped: "quota_exceeded" });
      continue;
    }

    const providerRuntime = provider as ProviderRuntime;
    const { data: apiKeyResult } = await serviceClient.rpc(
      "get_ai_provider_api_key_for_runtime" as never,
      {
        p_provider_id: model.provider_id,
      } as never,
    );
    const apiKey = (apiKeyResult as string | null) ?? null;
    if (providerNeedsSecret(providerRuntime.provider_type) && !apiKey) {
      trace.push({ provider_id: model.provider_id, model_id: model.model_id, skipped: "secret_missing" });
      continue;
    }

    const configured = model.params ?? {};
    const requested = input.params.max_tokens ?? input.params.max_output_tokens ?? input.params.max_completion_tokens;
    const ceiling = outputLimit(configured);
    const params = {
      ...configured,
      ...input.params,
      max_tokens: requested == null ? ceiling : Math.min(ceiling, outputLimit(input.params)),
    };
    const last = trace.at(-1);
    const { data: reservation, error: reserveError } = await serviceClient.rpc(
      (daily ? "reserve_lab_attempt" : "reserve_ai_attempt") as never,
      {
        p_provider: model.provider_id,
        p_model: model.model_id,
        p_feature: feature,
        p_reason: last?.error ?? last?.skipped ?? null,
        p_bytes: new TextEncoder().encode(JSON.stringify({ messages, params })).length + 128,
        p_max: outputLimit(params),
      } as never,
    );
    const hold = reservation as { id?: string; error?: string } | null;
    if (reserveError || !hold) throw Error("reservation_failed");
    if (!hold.id) {
      trace.push({ provider_id: model.provider_id, model_id: model.model_id, skipped: hold.error });
      continue;
    }
    let tokens: TokenUsage = { input_tokens: 0, output_tokens: 0, requests: 1 };
    let result;
    let failure = "";
    try {
      result = await invokeChat({
        provider: providerRuntime,
        apiKey,
        modelId: model.model_id,
        messages,
        params,
        onUsage: (u) => {
          tokens = u;
        },
      });
      if (!validDrawCommentary(result.output, daily ? 2400 : 5000)) failure = "blocked";
    } catch (err) {
      if (tokens.input_tokens || tokens.output_tokens)
        failure = err instanceof ContentBlocked ? "blocked" : "invalid_response";
      else if (err instanceof Error && /^HTTP (?:400|401|403|404|413|422|429)$/.test(err.message))
        failure = err.message;
      else if (err instanceof Error && err.message === "invalid_provider_url") failure = "provider_unavailable";
      else failure = "usage_unknown";
    }
    // Rozliczenie używa stawek zapisanych przy rezerwacji i blokady wiersza próby.
    const { data: usageId, error: settleError } = await serviceClient.rpc(
      "finish_ai_attempt" as never,
      {
        p_id: hold.id,
        p_category: input.category,
        p_outcome: failure || "ok",
        p_input: tokens.input_tokens,
        p_cached: tokens.cached_input_tokens ?? 0,
        p_output: tokens.output_tokens,
      } as never,
    );
    if (settleError || ((!failure || tokens.input_tokens || tokens.output_tokens) && !usageId))
      return jsonResponse({ error: "Nie udało się zarejestrować użycia modelu." }, 500);
    if (failure === "blocked") return jsonResponse({ success: false, error: "Odpowiedź AI nie spełnia wymagań." }, 422);
    if (failure === "usage_unknown" || failure === "invalid_response")
      return jsonResponse(
        { success: false, error: "Nie udało się potwierdzić odpowiedzi AI.", error_code: failure },
        502,
      );
    if (!result) {
      trace.push({ provider_id: model.provider_id, model_id: model.model_id, error: failure });
      await serviceClient
        .from("ai_providers")
        .update({ status: "degraded", last_connection_error: failure })
        .eq("id", model.provider_id);
      // Po wysłaniu danych kolejna próba użytkownika wymaga nowej zgody.
      if (!daily && failure !== "provider_unavailable")
        return jsonResponse(
          {
            success: false,
            error: "Dostawca AI odrzucił zapytanie. Ponowienie wymaga zgody.",
            error_code: "provider_rejected",
          },
          502,
        );
      continue;
    }
    try {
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
    } catch {
      return jsonResponse({ success: false, error: "Nie udało się zarejestrować użycia modelu." }, 500);
    }
  }

  if (trace.some((t) => t.skipped === "quota_exceeded"))
    return jsonResponse(
      { error: "Brak wolnych środków w miesięcznym budżecie AI na to zapytanie.", error_code: "quota_exceeded" },
      429,
    );
  if (trace.some((t) => t.skipped === "pricing_missing"))
    return jsonResponse({ error: "Brak cennika lub kursu waluty dla limitu AI.", error_code: "pricing_missing" }, 503);
  return jsonResponse(
    { success: false, error: "Wszystkie modele fallback zawiodły", error_code: "all_models_failed", trace },
    502,
  );
}

async function runDaily(client: ServiceClient) {
  const { data, error } = await client.rpc("claim_draw_analysis");
  if (error) throw Error("claim_failed");
  if (!data) return jsonResponse({ status: "idle" });
  const snapshot = data as Snapshot;
  let status = "failed",
    commentary: string | null = null,
    model: string | null = null;
  try {
    const messages = dailyMessages(snapshot);
    if (messages) {
      const response = await handleInvoke(client, null, {
        action: "invoke",
        category: "chat",
        messages,
        params: { max_tokens: 1600, temperature: 0.2 },
        metadata: { module: "draws", source_kind: "strategy_report" },
      });
      const result = await response.json();
      if (result.error_code === "quota_exceeded") status = "budget";
      if (
        response.ok &&
        typeof result.output === "string" &&
        result.output.trim() &&
        result.output.length <= 2400 &&
        !/https?:|www\.|<[^>]+>/i.test(result.output)
      ) {
        status = "ready";
        commentary = result.output.trim();
        model = result.model_id;
      }
    }
  } catch {
    status = "failed";
  }
  const saved = await client
    .from("draw_lab_analysis")
    .update({ status, commentary, model })
    .eq("report_day", snapshot.day)
    .eq("status", "running")
    .select("report_day")
    .single();
  if (saved.error) throw Error("save_failed");
  return jsonResponse({ status }, status === "failed" ? 502 : 200);
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return corsPreflight();
  if (req.method !== "POST") return jsonResponse({ error: "Dozwolone są wyłącznie żądania POST." }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "Unauthorized" }, 401);

    const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (secret && authHeader === `Bearer ${secret}` && req.method === "POST") {
      const job = await req.json();
      if (job?.action === "lab_daily") return await runDaily(createServiceClient());
      return jsonResponse({ error: "Forbidden" }, 403);
    }
    const callerClient = createCallerClient(authHeader);
    const serviceClient = createServiceClient();
    const { id: userId } = await requireAuthenticatedUser(callerClient);

    const body = await req.json();
    const parsed = invokeSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ error: "Walidacja nieudana", details: parsed.error.issues }, 400);
    }

    return await handleInvoke(serviceClient, userId, parsed.data);
  } catch (err) {
    if (err instanceof AuthError) return jsonResponse({ error: err.message }, err.status);
    const message = "Wewnętrzny błąd serwera";
    return jsonResponse({ error: message }, 500);
  }
});
