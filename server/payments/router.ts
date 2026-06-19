import type { IncomingMessage, ServerResponse } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { readLimitedJsonBody, readLimitedRawBody } from "../api/body";
import { applyCorsHeaders } from "../bootstrap/cors";
import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import { serverSupabaseUrl } from "../bootstrap/supabase-url";
import type { BootstrapRuntimeConfig } from "../bootstrap/types";
import { ApiError, toApiError } from "../backups/errors";
import { parseBearerToken } from "../backups/utils";

type AuthContext = {
  userId: string;
  email: string | null;
  runtimeConfig: BootstrapRuntimeConfig;
  serviceClient: SupabaseClient;
};

type PaymentProvider = {
  id: string;
  key: string;
  name: string;
  provider_type: "stripe" | "buymeacoffee" | "custom";
  is_enabled: boolean;
  public_config: Record<string, unknown>;
};

type PaymentPlan = {
  id: string;
  key: string;
  name: string;
  entitlement_keys: string[];
  duration_days: number | null;
  is_active: boolean;
};

type PaymentMapping = {
  id: string;
  provider_id: string;
  plan_id: string;
  external_price_id: string | null;
  external_level_id: string | null;
  min_amount: number | null;
  currency: string;
  mode: "payment" | "subscription" | "support";
  checkout_enabled: boolean;
};

type StripeCheckoutSession = {
  id: string;
  url: string | null;
  amount_total?: number | null;
  currency?: string | null;
};

function normalizePath(req: IncomingMessage): string {
  return new URL(req.url ?? "/", "http://localhost").pathname;
}

function writeJson(req: IncomingMessage, res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  applyCorsHeaders(req, res);
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, "validation_error", `Brak pola ${field}.`);
  }
  return value.trim();
}

function createServiceClient(runtimeConfig: BootstrapRuntimeConfig): SupabaseClient {
  return createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.service_role_key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function loadRuntimeConfig(): Promise<BootstrapRuntimeConfig> {
  const runtimeConfig = await new RuntimeConfigStore().load();
  if (!runtimeConfig) {
    throw new ApiError(503, "missing_runtime_config", "Brak aktywnej konfiguracji runtime.");
  }
  return runtimeConfig;
}

async function requireUserContext(req: IncomingMessage): Promise<AuthContext> {
  const token = parseBearerToken(req.headers.authorization);
  if (!token) {
    throw new ApiError(401, "unauthorized", "Brak tokenu autoryzacji.");
  }

  const runtimeConfig = await loadRuntimeConfig();
  const authClient = createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.anon_key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await authClient.auth.getUser();
  if (error || !data.user) {
    throw new ApiError(401, "unauthorized", "Nieprawidłowy token autoryzacji.");
  }

  return {
    userId: data.user.id,
    email: data.user.email ?? null,
    runtimeConfig,
    serviceClient: createServiceClient(runtimeConfig),
  };
}

async function requireWebhookContext(): Promise<{ runtimeConfig: BootstrapRuntimeConfig; serviceClient: SupabaseClient }> {
  const runtimeConfig = await loadRuntimeConfig();
  return { runtimeConfig, serviceClient: createServiceClient(runtimeConfig) };
}

async function getProvider(serviceClient: SupabaseClient, key: string): Promise<PaymentProvider> {
  const { data, error } = await serviceClient
    .from("payment_providers")
    .select("*")
    .eq("key", key)
    .maybeSingle();
  if (error) throw new ApiError(500, "payment_provider_read_failed", error.message);
  if (!data) throw new ApiError(404, "payment_provider_not_found", "Nie znaleziono providera płatności.");
  return data as PaymentProvider;
}

async function getMappingBundle(serviceClient: SupabaseClient, mappingId: string) {
  const { data: mapping, error: mappingError } = await serviceClient
    .from("payment_provider_plan_mappings")
    .select("*")
    .eq("id", mappingId)
    .maybeSingle();
  if (mappingError) throw new ApiError(500, "payment_mapping_read_failed", mappingError.message);
  if (!mapping) throw new ApiError(404, "payment_mapping_not_found", "Nie znaleziono mapowania płatności.");

  const typedMapping = mapping as PaymentMapping;
  const [{ data: provider, error: providerError }, { data: plan, error: planError }] = await Promise.all([
    serviceClient.from("payment_providers").select("*").eq("id", typedMapping.provider_id).maybeSingle(),
    serviceClient.from("payment_plans").select("*").eq("id", typedMapping.plan_id).maybeSingle(),
  ]);
  if (providerError) throw new ApiError(500, "payment_provider_read_failed", providerError.message);
  if (planError) throw new ApiError(500, "payment_plan_read_failed", planError.message);
  if (!provider || !plan) throw new ApiError(404, "payment_mapping_invalid", "Mapowanie nie wskazuje aktywnego planu lub providera.");

  return {
    mapping: typedMapping,
    provider: provider as PaymentProvider,
    plan: plan as PaymentPlan,
  };
}

function appBaseUrl(req: IncomingMessage): string {
  if (process.env.NODE_ENV === "production") {
    const configured = process.env.APP_BASE_URL?.trim();
    if (!configured) {
      throw new ApiError(503, "app_base_url_missing", "APP_BASE_URL jest wymagany w production.");
    }
    return configured.replace(/\/+$/, "");
  }

  if (process.env.APP_BASE_URL?.trim()) {
    return process.env.APP_BASE_URL.trim().replace(/\/+$/, "");
  }
  const proto = req.headers["x-forwarded-proto"] ?? "http";
  const host = req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost";
  return `${Array.isArray(proto) ? proto[0] : proto}://${Array.isArray(host) ? host[0] : host}`;
}

async function createStripeCheckoutSession(input: {
  req: IncomingMessage;
  auth: AuthContext;
  mapping: PaymentMapping;
  provider: PaymentProvider;
  plan: PaymentPlan;
}): Promise<StripeCheckoutSession> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new ApiError(503, "stripe_secret_missing", "Brak STRIPE_SECRET_KEY w środowisku.");
  }
  if (!input.mapping.external_price_id) {
    throw new ApiError(400, "stripe_price_missing", "Mapowanie Stripe wymaga external_price_id.");
  }

  const baseUrl = appBaseUrl(input.req);
  const params = new URLSearchParams();
  params.set("mode", input.mapping.mode === "subscription" ? "subscription" : "payment");
  params.set("line_items[0][price]", input.mapping.external_price_id);
  params.set("line_items[0][quantity]", "1");
  params.set("success_url", `${baseUrl}/payments?checkout=success&session_id={CHECKOUT_SESSION_ID}`);
  params.set("cancel_url", `${baseUrl}/payments?checkout=cancelled`);
  params.set("client_reference_id", input.auth.userId);
  if (input.auth.email) params.set("customer_email", input.auth.email);
  params.set("metadata[user_id]", input.auth.userId);
  params.set("metadata[provider_id]", input.provider.id);
  params.set("metadata[provider_key]", input.provider.key);
  params.set("metadata[plan_id]", input.plan.id);
  params.set("metadata[mapping_id]", input.mapping.id);

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params,
  });

  const payload = await response.json() as StripeCheckoutSession & { error?: { message?: string } };
  if (!response.ok) {
    throw new ApiError(502, "stripe_checkout_failed", payload.error?.message ?? "Stripe Checkout zwrócił błąd.");
  }
  return payload;
}

function verifyStripeSignature(rawBody: Buffer, signatureHeader: string | undefined): void {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) throw new ApiError(503, "stripe_webhook_secret_missing", "Brak STRIPE_WEBHOOK_SECRET w środowisku.");
  if (!signatureHeader) throw new ApiError(400, "stripe_signature_missing", "Brak nagłówka Stripe-Signature.");

  const parts = Object.fromEntries(signatureHeader.split(",").map((part) => {
    const [key, value] = part.split("=");
    return [key, value];
  }));
  const timestamp = parts.t;
  const expected = parts.v1;
  if (!timestamp || !expected) throw new ApiError(400, "stripe_signature_invalid", "Nieprawidłowy format Stripe-Signature.");

  const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > 300) {
    throw new ApiError(400, "stripe_signature_expired", "Stripe-Signature jest poza dopuszczalnym oknem czasu.");
  }

  const actual = createHmac("sha256", secret).update(`${timestamp}.${rawBody.toString("utf8")}`).digest("hex");
  const actualBuffer = Buffer.from(actual, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) {
    throw new ApiError(400, "stripe_signature_invalid", "Nieprawidłowa sygnatura Stripe.");
  }
}

function verifyBuyMeACoffeeSignature(rawBody: Buffer, req: IncomingMessage): void {
  const secret = process.env.BUYMEACOFFEE_WEBHOOK_SECRET?.trim();
  const allowUnsignedDev =
    process.env.BUYMEACOFFEE_ALLOW_UNSIGNED_WEBHOOKS === "true" &&
    process.env.NODE_ENV !== "production";
  if (!secret) {
    if (allowUnsignedDev) return;
    throw new ApiError(503, "bmc_signature_secret_missing", "Brak konfiguracji sekretu webhooka Buy Me a Coffee.");
  }
  const supplied = String(
    req.headers["x-buymeacoffee-signature"]
    ?? req.headers["x-bmc-signature"]
    ?? req.headers["x-webhook-signature"]
    ?? "",
  ).replace(/^sha256=/, "");
  if (!supplied) throw new ApiError(400, "bmc_signature_missing", "Brak sygnatury Buy Me a Coffee.");

  const actual = createHmac("sha256", secret).update(rawBody).digest("hex");
  const actualBuffer = Buffer.from(actual, "hex");
  const suppliedBuffer = Buffer.from(supplied, "hex");
  if (actualBuffer.length !== suppliedBuffer.length || !timingSafeEqual(actualBuffer, suppliedBuffer)) {
    throw new ApiError(400, "bmc_signature_invalid", "Nieprawidłowa sygnatura Buy Me a Coffee.");
  }
}

function centsToAmount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value / 100 : 0;
}

async function recordEventOnce(serviceClient: SupabaseClient, providerKey: string, externalEventId: string, eventType: string, payload: unknown) {
  const { data: existing, error: existingError } = await serviceClient
    .from("payment_events")
    .select("id,status")
    .eq("provider_key", providerKey)
    .eq("external_event_id", externalEventId)
    .maybeSingle();
  if (existingError) throw new ApiError(500, "payment_event_read_failed", existingError.message);
  if (existing) return { id: String(existing.id), duplicate: true };

  const { data, error } = await serviceClient
    .from("payment_events")
    .insert({ provider_key: providerKey, external_event_id: externalEventId, event_type: eventType, payload })
    .select("id")
    .single();
  if (error) throw new ApiError(500, "payment_event_insert_failed", error.message);
  return { id: String(data.id), duplicate: false };
}

async function grantEntitlement(input: {
  serviceClient: SupabaseClient;
  userId: string;
  planId: string;
  providerKey: string;
  source: "payment" | "subscription";
  transactionId?: string | null;
  subscriptionId?: string | null;
}) {
  const { data: plan, error } = await input.serviceClient
    .from("payment_plans")
    .select("duration_days, entitlement_keys")
    .eq("id", input.planId)
    .maybeSingle();
  if (error || !plan) return;

  const durationDays = (plan as { duration_days: number | null }).duration_days;
  const expiresAt = durationDays ? new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString() : null;
  await input.serviceClient.from("user_plan_entitlements").insert({
    user_id: input.userId,
    plan_id: input.planId,
    provider_key: input.providerKey,
    source: input.source,
    transaction_id: input.transactionId ?? null,
    subscription_id: input.subscriptionId ?? null,
    status: "active",
    entitlement_keys: (plan as { entitlement_keys: string[] }).entitlement_keys ?? [],
    expires_at: expiresAt,
  });
}

async function processStripeEvent(serviceClient: SupabaseClient, event: Record<string, unknown>) {
  const provider = await getProvider(serviceClient, "stripe");
  const object = ((event.data as Record<string, unknown>)?.object ?? {}) as Record<string, unknown>;

  if (event.type === "checkout.session.completed") {
    const metadata = (object.metadata ?? {}) as Record<string, unknown>;
    const userId = String(metadata.user_id ?? object.client_reference_id ?? "");
    const mappingId = String(metadata.mapping_id ?? "");
    const planId = String(metadata.plan_id ?? "");
    if (!userId || !mappingId || !planId) return;

    const customerDetails = (object.customer_details ?? {}) as Record<string, unknown>;

    const { data: transaction } = await serviceClient
      .from("payment_transactions")
      .upsert({
        user_id: userId,
        provider_id: provider.id,
        mapping_id: mappingId,
        external_transaction_id: String(object.payment_intent ?? object.id),
        amount: centsToAmount(object.amount_total),
        currency: String(object.currency ?? "USD").toUpperCase(),
        status: object.payment_status === "paid" ? "succeeded" : "pending",
        payer_email: customerDetails.email ?? object.customer_email ?? null,
        raw_payload: object,
        occurred_at: new Date((Number(event.created) || Date.now() / 1000) * 1000).toISOString(),
      }, { onConflict: "provider_id,external_transaction_id" })
      .select("id")
      .single();

    await serviceClient
      .from("payment_checkout_sessions")
      .update({ status: "completed", external_session_id: object.id })
      .eq("external_session_id", object.id);

    if (object.subscription) {
      const { data: subscription } = await serviceClient
        .from("payment_subscriptions")
        .upsert({
          user_id: userId,
          provider_id: provider.id,
          mapping_id: mappingId,
          external_subscription_id: String(object.subscription),
          status: "active",
          raw_payload: object,
        }, { onConflict: "provider_id,external_subscription_id" })
        .select("id")
        .single();
      await grantEntitlement({ serviceClient, userId, planId, providerKey: "stripe", source: "subscription", subscriptionId: subscription?.id ?? null });
    } else if (transaction?.id) {
      await grantEntitlement({ serviceClient, userId, planId, providerKey: "stripe", source: "payment", transactionId: transaction.id });
    }
  }
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function firstNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  }
  return null;
}

async function processBuyMeACoffeeEvent(serviceClient: SupabaseClient, payload: Record<string, unknown>, eventId: string) {
  const provider = await getProvider(serviceClient, "buymeacoffee");
  const data = payload.data as Record<string, unknown> | undefined;
  const amount = firstNumber(payload.amount, payload.amount_cents ? Number(payload.amount_cents) / 100 : null, data?.amount) ?? 0;
  const currency = firstString(payload.currency, data?.currency) ?? "USD";
  const email = firstString(payload.supporter_email, payload.payer_email, payload.email, data?.supporter_email, data?.email);
  const externalLevel = firstString(payload.support_level_id, payload.membership_level_id, data?.support_level_id, data?.membership_level_id);

  const userId = firstString(payload.user_id, data?.user_id);

  let mapping: PaymentMapping | null = null;
  let mappingQuery = serviceClient
    .from("payment_provider_plan_mappings")
    .select("*")
    .eq("provider_id", provider.id)
    .eq("checkout_enabled", true)
    .lte("min_amount", amount)
    .order("min_amount", { ascending: false })
    .limit(1);
  if (externalLevel) mappingQuery = mappingQuery.eq("external_level_id", externalLevel);
  const { data: mappingRows } = await mappingQuery;
  mapping = ((mappingRows ?? [])[0] as PaymentMapping | undefined) ?? null;

  const status = userId && mapping ? "succeeded" : "unmatched";
  const { data: transaction } = await serviceClient
    .from("payment_transactions")
    .upsert({
      user_id: userId,
      provider_id: provider.id,
      mapping_id: mapping?.id ?? null,
      external_transaction_id: eventId,
      amount,
      currency: currency.toUpperCase(),
      status,
      payer_email: email,
      raw_payload: payload,
      occurred_at: new Date().toISOString(),
    }, { onConflict: "provider_id,external_transaction_id" })
    .select("id")
    .single();

  if (userId && mapping && transaction?.id) {
    await grantEntitlement({
      serviceClient,
      userId,
      planId: mapping.plan_id,
      providerKey: "buymeacoffee",
      source: "payment",
      transactionId: transaction.id,
    });
  }
}

export async function handlePaymentsApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = normalizePath(req);
  if (!path.startsWith("/api/payments")) {
    return false;
  }

  if (req.method === "OPTIONS") {
    writeJson(req, res, 200, { ok: true });
    return true;
  }

  try {
    if (req.method === "POST" && path === "/api/payments/checkout") {
      const auth = await requireUserContext(req);
      const body = await readLimitedJsonBody(req);
      const mappingId = requiredString(body.mapping_id, "mapping_id");
      const { mapping, provider, plan } = await getMappingBundle(auth.serviceClient, mappingId);
      if (!provider.is_enabled || !plan.is_active || !mapping.checkout_enabled) {
        throw new ApiError(400, "payment_mapping_inactive", "Wybrane mapowanie płatności jest nieaktywne.");
      }
      if (provider.provider_type !== "stripe") {
        throw new ApiError(400, "checkout_provider_unsupported", "Checkout backendowy jest dostępny tylko dla Stripe.");
      }

      const session = await createStripeCheckoutSession({ req, auth, mapping, provider, plan });
      await auth.serviceClient.from("payment_checkout_sessions").insert({
        user_id: auth.userId,
        provider_id: provider.id,
        mapping_id: mapping.id,
        status: "pending",
        external_session_id: session.id,
        external_url: session.url,
        amount: centsToAmount(session.amount_total),
        currency: session.currency?.toUpperCase() ?? mapping.currency,
        metadata: { provider_key: provider.key, plan_id: plan.id },
      });
      writeJson(req, res, 200, { checkoutUrl: session.url, sessionId: session.id });
      return true;
    }

    if (req.method === "POST" && path === "/api/payments/webhooks/stripe") {
      const rawBody = await readLimitedRawBody(req);
      verifyStripeSignature(rawBody, String(req.headers["stripe-signature"] ?? ""));
      const event = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;
      const { serviceClient } = await requireWebhookContext();
      const eventRow = await recordEventOnce(serviceClient, "stripe", String(event.id), String(event.type), event);
      if (!eventRow.duplicate) {
        await processStripeEvent(serviceClient, event);
        await serviceClient
          .from("payment_events")
          .update({ status: "processed", processed_at: new Date().toISOString() })
          .eq("id", eventRow.id);
      }
      writeJson(req, res, 200, { received: true, duplicate: eventRow.duplicate });
      return true;
    }

    if (req.method === "POST" && path === "/api/payments/webhooks/buymeacoffee") {
      const rawBody = await readLimitedRawBody(req);
      verifyBuyMeACoffeeSignature(rawBody, req);
      const payload = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;
      const eventId = firstString(payload.id, payload.event_id, (payload.data as Record<string, unknown>)?.id) ?? `bmc_${Date.now()}`;
      const eventType = firstString(payload.type, payload.event, payload.event_type) ?? "support.created";
      const { serviceClient } = await requireWebhookContext();
      const eventRow = await recordEventOnce(serviceClient, "buymeacoffee", eventId, eventType, payload);
      if (!eventRow.duplicate) {
        await processBuyMeACoffeeEvent(serviceClient, payload, eventId);
        await serviceClient
          .from("payment_events")
          .update({ status: "processed", processed_at: new Date().toISOString() })
          .eq("id", eventRow.id);
      }
      writeJson(req, res, 200, { received: true, duplicate: eventRow.duplicate });
      return true;
    }

    writeJson(req, res, 404, { error: "Nie znaleziono endpointu płatności.", code: "not_found" });
    return true;
  } catch (error: unknown) {
    const apiError = toApiError(error);
    writeJson(req, res, apiError.status, { error: apiError.message, code: apiError.code });
    return true;
  }
}
