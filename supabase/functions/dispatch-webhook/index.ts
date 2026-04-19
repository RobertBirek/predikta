import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const FUNCTION_TIME_BUDGET_MS = 28_000;
const DEFAULT_TIMEOUT_SECONDS = 10;
const DEFAULT_RETRY_COUNT = 3;

type WebhookRow = {
  id: string;
  name: string;
  url: string;
  events: string[];
  is_active: boolean;
  secret_ref?: string | null;
  retry_count?: number | null;
  timeout_seconds?: number | null;
  secret?: string | null;
};

function hmacSign(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  return crypto.subtle
    .importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
    .then((key) => crypto.subtle.sign("HMAC", key, enc.encode(payload)))
    .then((sig) => Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join(""));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object") {
    return value as Record<string, unknown>;
  }
  return {};
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function parseRetryCount(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return DEFAULT_RETRY_COUNT;
  }
  return clamp(Math.floor(value), 0, 10);
}

function parseTimeoutSeconds(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return DEFAULT_TIMEOUT_SECONDS;
  }
  return clamp(Math.floor(value), 1, 30);
}

async function resolveWebhookSecret(
  supabaseAdmin: ReturnType<typeof createClient>,
  webhook: WebhookRow,
): Promise<string | null> {
  const secretRef = typeof webhook.secret_ref === "string" ? webhook.secret_ref.trim() : "";
  if (secretRef) {
    const { data, error } = await supabaseAdmin.rpc("get_webhook_secret", { _secret_ref: secretRef });
    if (error) {
      throw new Error(`vault_read_failed: ${error.message}`);
    }

    if (typeof data === "string" && data.trim()) {
      return data;
    }
  }

  const legacySecret = typeof webhook.secret === "string" ? webhook.secret.trim() : "";
  return legacySecret || null;
}

async function insertWebhookAttemptLog(input: {
  supabaseAdmin: ReturnType<typeof createClient>;
  webhookId: string;
  event: string;
  payload: Record<string, unknown>;
  attemptNumber: number;
  responseStatus: number | null;
  responseBody: string;
  isSuccess: boolean;
}) {
  await input.supabaseAdmin.from("webhook_logs").insert({
    webhook_id: input.webhookId,
    event: input.event,
    payload: input.payload,
    response_status: input.responseStatus,
    response_body: input.responseBody,
    success: input.isSuccess,
    is_success: input.isSuccess,
    attempt_number: input.attemptNumber,
  });
}

async function dispatchToWebhook(input: {
  supabaseAdmin: ReturnType<typeof createClient>;
  webhook: WebhookRow;
  event: string;
  payload: Record<string, unknown>;
  functionStartedAt: number;
}) {
  const secret = await resolveWebhookSecret(input.supabaseAdmin, input.webhook);
  const timeoutSeconds = parseTimeoutSeconds(input.webhook.timeout_seconds);
  const retryCount = parseRetryCount(input.webhook.retry_count);
  const maxAttempts = retryCount + 1;

  let lastStatus: number | null = null;
  let lastBody = "";

  for (let attemptNumber = 1; attemptNumber <= maxAttempts; attemptNumber += 1) {
    const body = JSON.stringify({ event: input.event, payload: input.payload, timestamp: new Date().toISOString() });
    const headers: Record<string, string> = { "Content-Type": "application/json" };

    if (secret) {
      headers["X-Webhook-Signature"] = await hmacSign(secret, body);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort("timeout"), timeoutSeconds * 1000);

    let responseStatus: number | null = null;
    let responseBody = "";
    let isSuccess = false;

    try {
      const response = await fetch(input.webhook.url, {
        method: "POST",
        headers,
        body,
        signal: controller.signal,
      });

      responseStatus = response.status;
      responseBody = (await response.text()).slice(0, 1000);
      isSuccess = response.ok;
    } catch (error) {
      const asError = error as Error;
      const isTimeout = asError?.name === "AbortError";
      responseBody = isTimeout ? "timeout" : (asError?.message || "Network error");
      isSuccess = false;
    } finally {
      clearTimeout(timeoutId);
    }

    await insertWebhookAttemptLog({
      supabaseAdmin: input.supabaseAdmin,
      webhookId: input.webhook.id,
      event: input.event,
      payload: input.payload,
      attemptNumber,
      responseStatus,
      responseBody,
      isSuccess,
    });

    lastStatus = responseStatus;
    lastBody = responseBody;

    if (isSuccess) {
      return {
        webhook_id: input.webhook.id,
        success: true,
        is_success: true,
        attempts: attemptNumber,
        status: responseStatus,
        response_body: responseBody,
      };
    }

    if (attemptNumber >= maxAttempts) {
      break;
    }

    const delayMs = Math.pow(2, attemptNumber) * 1000;
    const elapsed = Date.now() - input.functionStartedAt;
    const remainingBudget = FUNCTION_TIME_BUDGET_MS - elapsed;

    if (remainingBudget <= delayMs + timeoutSeconds * 1000 + 250) {
      await insertWebhookAttemptLog({
        supabaseAdmin: input.supabaseAdmin,
        webhookId: input.webhook.id,
        event: input.event,
        payload: {
          ...input.payload,
          retry_state: "queued_for_retry",
          queued_attempt_number: attemptNumber + 1,
        },
        attemptNumber: attemptNumber + 1,
        responseStatus: null,
        responseBody: "queued_for_retry",
        isSuccess: false,
      });

      return {
        webhook_id: input.webhook.id,
        success: false,
        is_success: false,
        attempts: attemptNumber,
        status: lastStatus,
        response_body: "queued_for_retry",
      };
    }

    await sleep(delayMs);
  }

  return {
    webhook_id: input.webhook.id,
    success: false,
    is_success: false,
    attempts: maxAttempts,
    status: lastStatus,
    response_body: lastBody,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });
    }

    const supabaseAdmin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const callerClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const {
      data: { user },
      error: authErr,
    } = await callerClient.auth.getUser();

    if (authErr || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });
    }

    const { data: roles } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", user.id);
    const isAdmin = roles?.some((roleRow) => roleRow.role === "admin" || roleRow.role === "super_admin");
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: corsHeaders });
    }

    const body = await req.json();
    const event = typeof body?.event === "string" ? body.event.trim() : "";
    const webhookId = typeof body?.webhook_id === "string" ? body.webhook_id : null;
    const payload = asRecord(body?.payload);

    if (!event) {
      return new Response(JSON.stringify({ error: "event is required" }), { status: 400, headers: corsHeaders });
    }

    const { data: eventDefinition, error: eventError } = await supabaseAdmin
      .from("webhook_events")
      .select("code")
      .eq("code", event)
      .eq("is_active", true)
      .maybeSingle();

    if (eventError) {
      return new Response(JSON.stringify({ error: eventError.message }), { status: 500, headers: corsHeaders });
    }

    if (!eventDefinition) {
      return new Response(
        JSON.stringify({ error: "webhook_event_not_found", code: "webhook_event_not_found" }),
        { status: 404, headers: corsHeaders },
      );
    }

    let matching: WebhookRow[] = [];

    if (webhookId) {
      const { data: targetWebhook, error: targetErr } = await supabaseAdmin
        .from("webhooks")
        .select("*")
        .eq("id", webhookId)
        .maybeSingle();

      if (targetErr) {
        return new Response(JSON.stringify({ error: targetErr.message }), { status: 400, headers: corsHeaders });
      }

      if (!targetWebhook) {
        return new Response(JSON.stringify({ error: "Webhook nie istnieje" }), { status: 404, headers: corsHeaders });
      }

      matching = [targetWebhook as unknown as WebhookRow];
    } else {
      const { data: webhooks, error: listError } = await supabaseAdmin
        .from("webhooks")
        .select("*")
        .eq("is_active", true);

      if (listError) {
        return new Response(JSON.stringify({ error: listError.message }), { status: 500, headers: corsHeaders });
      }

      matching = ((webhooks ?? []) as WebhookRow[]).filter((webhook) => {
        const subscribedEvents = Array.isArray(webhook.events) ? webhook.events : [];
        return subscribedEvents.includes(event);
      });
    }

    const functionStartedAt = Date.now();
    const results = await Promise.all(
      matching.map((webhook) => dispatchToWebhook({
        supabaseAdmin,
        webhook,
        event,
        payload,
        functionStartedAt,
      })),
    );

    await supabaseAdmin.from("audit_logs").insert({
      user_id: user.id,
      action: webhookId ? "webhook.test_dispatched" : "webhook.dispatched",
      entity_type: "webhook",
      entity_id: webhookId,
      details: {
        event,
        dispatched: results.length,
        success_count: results.filter((result) => result.success).length,
      },
    });

    return new Response(
      JSON.stringify({ dispatched: results.length, results }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(JSON.stringify({ error: message }), { status: 500, headers: corsHeaders });
  }
});
