import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("payments module contracts", () => {
  it("defines provider-agnostic payment tables, permissions and entitlement helper", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260607130000_payments_module.sql"),
      "utf8",
    );

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.payment_providers");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.payment_plans");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.payment_provider_plan_mappings");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.payment_transactions");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.user_plan_entitlements");
    expect(sql).toContain("'payments.manage'");
    expect(sql).toContain("ON CONFLICT (role, permission_id) DO NOTHING");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.get_active_entitlement_keys");
    expect(sql).toContain("_user_id = auth.uid() OR public.has_permission(auth.uid(), 'payments.read')");
    expect(sql).toContain("ALTER TABLE public.system_modules");
    expect(sql).toContain("required_entitlement_key");
  });

  it("grants payments permissions to super_admin after the original module migration", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260607133000_payments_super_admin_grants.sql"),
      "utf8",
    );

    expect(sql).toContain("'super_admin'::public.app_role");
    expect(sql).toContain("'payments.read'");
    expect(sql).toContain("'payments.manage'");
    expect(sql).toContain("'payments.events.read'");
    expect(sql).toContain("ON CONFLICT (role, permission_id) DO NOTHING");
  });

  it("keeps payment records protected by RLS and own-row policies", () => {
    const sql = readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20260607130000_payments_module.sql"),
      "utf8",
    );

    expect(sql).toContain("ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("user_id = auth.uid() OR public.has_permission(auth.uid(), 'payments.read')");
    expect(sql).toContain("public.has_permission(auth.uid(), 'payments.manage')");
    expect(sql).not.toContain("GRANT SELECT ON public.payment_transactions TO anon");
  });

  it("routes Stripe checkout and webhook handling through backend raw-body verification", () => {
    const src = readFileSync(path.resolve(process.cwd(), "server/payments/router.ts"), "utf8");

    expect(src).toContain("STRIPE_SECRET_KEY");
    expect(src).toContain("STRIPE_WEBHOOK_SECRET");
    expect(src).toContain("readLimitedRawBody(req)");
    expect(src).toContain("verifyStripeSignature");
    expect(src).toContain("bmc_signature_secret_missing");
    expect(src).toContain("timingSafeEqual");
    expect(src).toContain("https://api.stripe.com/v1/checkout/sessions");
    expect(src).not.toContain("VITE_STRIPE_SECRET");
  });
});
