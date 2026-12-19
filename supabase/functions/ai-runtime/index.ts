import {invokeChat,strategyDestination,applies,ContentBlocked,outputLimit,type TokenUsage} from "../_shared/chat.ts";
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
      .from("ai_monthly_provider_cost")
      .select("cost_pln")
      .eq("provider_id", providerId)
      .maybeSingle(),
  ]);

  if(budgetRes.error||usageRes.error)throw Error("budget_unavailable");
  return {
    budgetPln: Number(budgetRes.data?.budget_amount_pln ?? 0),
    usedPln: Number(usageRes.data?.cost_pln ?? 0),
    hardLimit: Boolean(budgetRes.data?.hard_limit_enabled),
  };
}

const features = new Set(["result","generated_set","period_report","strategy_report","dream_numbers","seo","section","translation"]);
async function handleInvoke(serviceClient: ServiceClient, userId: string, input: z.infer<typeof invokeSchema>) {
  await requirePermission(serviceClient, userId, "ai.runtime.invoke");

  const {data: limits,error: limitError}=await serviceClient.rpc("claim_rate_limit" as never,{
    _bucket:"ai.chat",_key:userId,_window_seconds:60,_max_requests:12
  } as never);
  if(limitError || !Array.isArray(limits) || !limits.length) throw Error("rate_limit_unavailable");
  if(!(limits[0] as {allowed:boolean}).allowed) return jsonResponse({error:"Limit zapytań AI. Spróbuj za minutę."},429);
  const { data: activeModels, error: modelsError } = await serviceClient.rpc("get_active_models" as never, {
    p_category: input.category,
  } as never);
  if (modelsError) return jsonResponse({ error: modelsError.message }, 500);

  const models = ((activeModels ?? []) as ActiveModel[]).filter(m=>applies(m.params,input.metadata));
  if (models.length === 0) {
    return jsonResponse({ error: "Brak aktywnego modelu dla sekcji", error_code: "no_active_model" }, 404);
  }

  const messages = input.messages ?? [{ role: "user", content: input.input ?? "" }];
  const trace: Array<Record<string, unknown>> = [];

  const source = String(input.metadata.module==="draws"?input.metadata.source_kind:input.metadata.source);
  const feature=features.has(source)?source:"other";
  for (const model of models) {
    const { data: provider } = await serviceClient
      .from("ai_providers")
      .select("id, name, provider_type, base_url, azure_deployment_name, default_currency, is_enabled, status, config")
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

    const params={...model.params,...input.params};
    const last=trace.at(-1);
    const {data: reservation,error: reserveError}=await serviceClient.rpc("reserve_ai_attempt" as never,{
      p_provider:model.provider_id,p_model:model.model_id,p_feature:feature,
      p_reason:last?.error ?? last?.skipped ?? null,
      p_bytes:new TextEncoder().encode(JSON.stringify({messages,params})).length+128,
      p_max:outputLimit(params)
    } as never);
    const hold=reservation as {id?:string;error?:string}|null;
    if(reserveError||!hold)throw Error("reservation_failed");
    if(!hold.id){
      trace.push({provider_id:model.provider_id,model_id:model.model_id,skipped:hold.error});
      continue;
    }
    let tokens:TokenUsage={input_tokens:0,output_tokens:0,requests:1};
    let result;
    let failure="";
    try {
      result=await invokeChat({provider:providerRuntime,apiKey,modelId:model.model_id,messages,params,onUsage:u=>{tokens=u;}});
    } catch(err) {
      failure=err instanceof ContentBlocked?"blocked":err instanceof Error && /^HTTP [0-9]{3}$/.test(err.message)?err.message:"provider_unavailable";
    }
    // finish_ai_attempt settles the hold through record_ai_model_usage in one transaction.
    const {data:usageId,error:settleError}=await serviceClient.rpc("finish_ai_attempt" as never,{
      p_id:hold.id,p_category:input.category,p_outcome:failure||"ok",
      p_input:tokens.input_tokens,p_cached:tokens.cached_input_tokens??0,p_output:tokens.output_tokens
    } as never);
    if(settleError)return jsonResponse({error:"Nie udało się zarejestrować użycia modelu."},500);
    if(failure==="blocked")return jsonResponse({success:false,error:"Odpowiedź zablokowana przez dostawcę."},422);
    if(!result){
      trace.push({provider_id:model.provider_id,model_id:model.model_id,error:failure});
      await serviceClient.from("ai_providers").update({status:"degraded",last_connection_error:failure}).eq("id",model.provider_id);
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
      return jsonResponse({success:false,error:"Nie udało się zarejestrować użycia modelu."},500);
    }
  }

  if(trace.some(t=>t.skipped==="quota_exceeded")) return jsonResponse({error:"Brak wolnych środków w miesięcznym budżecie AI na to zapytanie.",error_code:"quota_exceeded"},429);
  if(trace.some(t=>t.skipped==="pricing_missing")) return jsonResponse({error:"Brak cennika lub kursu waluty dla limitu AI.",error_code:"pricing_missing"},503);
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

    return await handleInvoke(serviceClient, userId, parsed.data);
  } catch (err) {
    if (err instanceof AuthError) return jsonResponse({ error: err.message }, err.status);
    const message = "Wewnętrzny błąd serwera";
    return jsonResponse({ error: message }, 500);
  }
});
