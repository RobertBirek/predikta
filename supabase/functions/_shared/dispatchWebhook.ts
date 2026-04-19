// Pure dispatch logic for webhooks. No Deno imports here so it can be
// imported by Vitest tests in the browser/node environment.
//
// Depends only on:
//  - global `fetch` (mockable in tests)
//  - an injected Supabase-like admin client (duck-typed below)
//  - `buildWebhookSignatureHeader` from `./webhookHmac.ts` (Web Crypto only)

import { buildWebhookSignatureHeader } from "./webhookHmac.ts";

export const FUNCTION_TIME_BUDGET_MS = 28_000;
export const DEFAULT_TIMEOUT_SECONDS = 10;
export const DEFAULT_RETRY_COUNT = 3;

export type WebhookRow = {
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

export type DispatchResult = {
  webhook_id: string;
  success: boolean;
  is_success: boolean;
  attempts: number;
  status: number | null;
  response_body: string;
};

// Minimal duck-typed admin client surface used by dispatch logic.
export type DispatchAdminClient = {
  rpc: (
    fn: string,
    params: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
  from: (table: string) => {
    insert: (row: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
  };
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function parseRetryCount(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return DEFAULT_RETRY_COUNT;
  }
  return clamp(Math.floor(value), 0, 10);
}

export function parseTimeoutSeconds(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return DEFAULT_TIMEOUT_SECONDS;
  }
  return clamp(Math.floor(value), 1, 30);
}

export async function resolveWebhookSecret(
  supabaseAdmin: DispatchAdminClient,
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
  supabaseAdmin: DispatchAdminClient;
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

export async function dispatchToWebhook(input: {
  supabaseAdmin: DispatchAdminClient;
  webhook: WebhookRow;
  event: string;
  payload: Record<string, unknown>;
  functionStartedAt: number;
  now?: () => number;
}): Promise<DispatchResult> {
  const now = input.now ?? Date.now;
  const secret = await resolveWebhookSecret(input.supabaseAdmin, input.webhook);
  const timeoutSeconds = parseTimeoutSeconds(input.webhook.timeout_seconds);
  const retryCount = parseRetryCount(input.webhook.retry_count);
  const maxAttempts = retryCount + 1;

  let lastStatus: number | null = null;
  let lastBody = "";

  for (let attemptNumber = 1; attemptNumber <= maxAttempts; attemptNumber += 1) {
    const body = JSON.stringify({
      event: input.event,
      payload: input.payload,
      timestamp: new Date().toISOString(),
    });
    const headers: Record<string, string> = { "Content-Type": "application/json" };

    const signatureHeader = await buildWebhookSignatureHeader(secret, body);
    if (signatureHeader) {
      headers["X-Webhook-Signature"] = signatureHeader;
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
    const elapsed = now() - input.functionStartedAt;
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
