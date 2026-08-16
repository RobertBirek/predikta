import { supabase } from "@/integrations/supabase/client";

export type PaymentProvider = {
  id: string;
  key: "stripe" | "buymeacoffee" | string;
  name: string;
  provider_type: "stripe" | "buymeacoffee" | "custom";
  is_enabled: boolean;
  public_config: Record<string, unknown>;
};

export type PaymentPlan = {
  id: string;
  key: string;
  name: string;
  description: string;
  entitlement_keys: string[];
  duration_days: number | null;
  is_active: boolean;
  sort_order: number;
};

export type PaymentMapping = {
  id: string;
  provider_id: string;
  plan_id: string;
  external_price_id: string | null;
  external_level_id: string | null;
  min_amount: number | null;
  currency: string;
  mode: "payment" | "subscription" | "support";
  public_label: string;
  checkout_enabled: boolean;
};

export type PaymentTransaction = {
  id: string;
  provider_id: string;
  mapping_id: string | null;
  amount: number;
  currency: string;
  status: "pending" | "succeeded" | "failed" | "refunded" | "unmatched";
  payer_email: string | null;
  occurred_at: string;
};

export type UserPlanEntitlement = {
  id: string;
  plan_id: string;
  status: "active" | "expired" | "revoked";
  entitlement_keys: string[];
  starts_at: string;
  expires_at: string | null;
  provider_key: string;
};

export type PaymentEvent = {
  id: string;
  provider_key: string;
  external_event_id: string;
  event_type: string;
  status: string;
  created_at: string;
  processed_at: string | null;
  error_message: string | null;
};

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Brak aktywnej sesji użytkownika.");
  return token;
}

export function providerById(providers: PaymentProvider[]) {
  return new Map(providers.map((provider) => [provider.id, provider]));
}

export function planById(plans: PaymentPlan[]) {
  return new Map(plans.map((plan) => [plan.id, plan]));
}

export async function listPaymentProviders(): Promise<PaymentProvider[]> {
  const { data, error } = (await supabase
    .from("payment_providers" as never)
    .select("*")
    .order("name")) as unknown as { data: PaymentProvider[] | null; error: { message: string } | null };
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listPaymentPlans(includeInactive = false): Promise<PaymentPlan[]> {
  let query = supabase
    .from("payment_plans" as never)
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true }) as never;
  if (!includeInactive) {
    query = (query as unknown as { eq: (column: string, value: unknown) => unknown }).eq("is_active", true) as never;
  }
  const { data, error } = (await query) as unknown as { data: PaymentPlan[] | null; error: { message: string } | null };
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listPaymentMappings(): Promise<PaymentMapping[]> {
  const { data, error } = (await supabase
    .from("payment_provider_plan_mappings" as never)
    .select("*")
    .order("created_at", { ascending: false })) as unknown as {
    data: PaymentMapping[] | null;
    error: { message: string } | null;
  };
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listMyPaymentTransactions(): Promise<PaymentTransaction[]> {
  const { data, error } = (await supabase
    .from("payment_transactions" as never)
    .select("id, provider_id, mapping_id, amount, currency, status, payer_email, occurred_at")
    .order("occurred_at", { ascending: false })
    .limit(25)) as unknown as { data: PaymentTransaction[] | null; error: { message: string } | null };
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listMyEntitlements(): Promise<UserPlanEntitlement[]> {
  const { data, error } = (await supabase
    .from("user_plan_entitlements" as never)
    .select("id, plan_id, status, entitlement_keys, starts_at, expires_at, provider_key")
    .order("created_at", { ascending: false })) as unknown as {
    data: UserPlanEntitlement[] | null;
    error: { message: string } | null;
  };
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listPaymentEvents(): Promise<PaymentEvent[]> {
  const { data, error } = (await supabase
    .from("payment_events" as never)
    .select("id, provider_key, external_event_id, event_type, status, created_at, processed_at, error_message")
    .order("created_at", { ascending: false })
    .limit(50)) as unknown as { data: PaymentEvent[] | null; error: { message: string } | null };
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createCheckoutSession(mappingId: string): Promise<{ checkoutUrl: string; sessionId: string }> {
  const token = await getAccessToken();
  const response = await fetch("/api/payments/checkout", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ mapping_id: mappingId }),
  });
  const payload = (await response.json()) as { checkoutUrl?: string; sessionId?: string; error?: string };
  if (!response.ok || !payload.checkoutUrl || !payload.sessionId) {
    throw new Error(payload.error ?? "Nie udało się utworzyć checkoutu.");
  }
  return { checkoutUrl: payload.checkoutUrl, sessionId: payload.sessionId };
}

export async function savePaymentProvider(provider: PaymentProvider): Promise<void> {
  const { error } = await supabase
    .from("payment_providers" as never)
    .update({
      name: provider.name,
      is_enabled: provider.is_enabled,
      public_config: provider.public_config,
    } as never)
    .eq("id", provider.id);
  if (error) throw new Error(error.message);
}

export async function upsertPaymentPlan(input: {
  id?: string;
  key: string;
  name: string;
  description: string;
  entitlement_keys: string[];
  duration_days: number | null;
  is_active: boolean;
  sort_order: number;
}): Promise<void> {
  const { error } = await supabase.from("payment_plans" as never).upsert(input as never, { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export async function upsertPaymentMapping(input: {
  id?: string;
  provider_id: string;
  plan_id: string;
  external_price_id: string | null;
  external_level_id: string | null;
  min_amount: number | null;
  currency: string;
  mode: "payment" | "subscription" | "support";
  public_label: string;
  checkout_enabled: boolean;
}): Promise<void> {
  const { error } = await supabase
    .from("payment_provider_plan_mappings" as never)
    .upsert(input as never, { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export function isActiveEntitlement(entitlement: UserPlanEntitlement) {
  return (
    entitlement.status === "active" &&
    (!entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now())
  );
}
