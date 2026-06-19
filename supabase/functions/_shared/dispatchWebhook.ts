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

const LOOPBACK_HOSTNAMES = new Set(["localhost", "ip6-localhost", "ip6-loopback"]);

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4) {
    return false;
  }
  const octets = parts.map((part) => Number(part));
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return false;
  }
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true; // this-host, 10/8, loopback
  if (a === 169 && b === 254) return true; // link-local (incl. 169.254.169.254 metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
  if (a === 192 && b === 168) return true; // 192.168/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10 CGNAT
  return false;
}

function isPrivateIpv6(host: string): boolean {
  const normalized = host.toLowerCase();
  if (normalized === "::1" || normalized === "::") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // unique-local fc00::/7
  if (
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb")
  ) {
    return true; // link-local fe80::/10
  }
  // IPv4-mapped, dotted form (::ffff:a.b.c.d).
  const mappedDotted = normalized.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (mappedDotted) {
    return isPrivateIpv4(mappedDotted[1]);
  }
  // IPv4-mapped, compressed hex form the URL parser produces (::ffff:a00:1).
  const mappedHex = normalized.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isPrivateIpv4(v4);
  }
  return false;
}

/**
 * SSRF guard for webhook delivery. The dispatcher is the actual outbound
 * request, so validating here protects even against URLs written directly
 * to the table (bypassing the UI). Rejects non-http(s) schemes, loopback /
 * private / link-local addresses, and non-FQDN hosts (internal Docker
 * service names like `kong`, `db`).
 */
export function evaluateWebhookUrlSafety(rawUrl: string): { allowed: boolean; reason: string } {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { allowed: false, reason: "invalid_url" };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { allowed: false, reason: "unsupported_scheme" };
  }

  // url.hostname keeps IPv6 literals wrapped in brackets ("[::1]"); strip them.
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host) {
    return { allowed: false, reason: "empty_host" };
  }
  if (LOOPBACK_HOSTNAMES.has(host)) {
    return { allowed: false, reason: "loopback_host" };
  }

  if (host.includes(":")) {
    return isPrivateIpv6(host) ? { allowed: false, reason: "private_ip" } : { allowed: true, reason: "ok" };
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return isPrivateIpv4(host) ? { allowed: false, reason: "private_ip" } : { allowed: true, reason: "ok" };
  }

  // Hostname (not an IP literal).
  if (!host.includes(".")) {
    return { allowed: false, reason: "non_fqdn_host" };
  }
  if (host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) {
    return { allowed: false, reason: "internal_tld" };
  }

  return { allowed: true, reason: "ok" };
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

  // SSRF guard: refuse to deliver to loopback/private/internal targets.
  const urlSafety = evaluateWebhookUrlSafety(input.webhook.url);
  if (!urlSafety.allowed) {
    const blockedBody = `blocked_unsafe_url: ${urlSafety.reason}`;
    await insertWebhookAttemptLog({
      supabaseAdmin: input.supabaseAdmin,
      webhookId: input.webhook.id,
      event: input.event,
      payload: input.payload,
      attemptNumber: 1,
      responseStatus: null,
      responseBody: blockedBody,
      isSuccess: false,
    });

    return {
      webhook_id: input.webhook.id,
      success: false,
      is_success: false,
      attempts: 0,
      status: null,
      response_body: blockedBody,
    };
  }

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
        redirect: "error",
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
