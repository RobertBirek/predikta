CREATE TABLE IF NOT EXISTS public.payment_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  provider_type text NOT NULL CHECK (provider_type IN ('stripe', 'buymeacoffee', 'custom')),
  is_enabled boolean NOT NULL DEFAULT false,
  public_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  entitlement_keys text[] NOT NULL DEFAULT ARRAY[]::text[],
  duration_days integer CHECK (duration_days IS NULL OR duration_days > 0),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_provider_plan_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES public.payment_providers(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.payment_plans(id) ON DELETE CASCADE,
  external_price_id text,
  external_level_id text,
  min_amount numeric(18, 2),
  currency text NOT NULL DEFAULT 'USD',
  mode text NOT NULL DEFAULT 'payment' CHECK (mode IN ('payment', 'subscription', 'support')),
  public_label text NOT NULL DEFAULT '',
  checkout_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_mapping_provider_external_unique UNIQUE (provider_id, external_price_id, external_level_id)
);

CREATE TABLE IF NOT EXISTS public.payment_checkout_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  mapping_id uuid REFERENCES public.payment_provider_plan_mappings(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'expired', 'failed')),
  external_session_id text UNIQUE,
  external_url text,
  amount numeric(18, 2),
  currency text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  provider_id uuid NOT NULL REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  mapping_id uuid REFERENCES public.payment_provider_plan_mappings(id) ON DELETE SET NULL,
  external_transaction_id text,
  amount numeric(18, 2) NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded', 'unmatched')),
  payer_email text,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_transactions_provider_external_unique UNIQUE (provider_id, external_transaction_id)
);

CREATE TABLE IF NOT EXISTS public.payment_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  provider_id uuid NOT NULL REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  mapping_id uuid REFERENCES public.payment_provider_plan_mappings(id) ON DELETE SET NULL,
  external_subscription_id text NOT NULL,
  status text NOT NULL DEFAULT 'unknown' CHECK (status IN ('active', 'past_due', 'canceled', 'incomplete', 'unknown')),
  current_period_end timestamptz,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_subscriptions_provider_external_unique UNIQUE (provider_id, external_subscription_id)
);

CREATE TABLE IF NOT EXISTS public.payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_key text NOT NULL,
  external_event_id text NOT NULL,
  event_type text NOT NULL,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'processed', 'failed', 'ignored')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_events_provider_external_unique UNIQUE (provider_key, external_event_id)
);

CREATE TABLE IF NOT EXISTS public.user_plan_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.payment_plans(id) ON DELETE RESTRICT,
  source text NOT NULL DEFAULT 'payment' CHECK (source IN ('payment', 'subscription', 'manual')),
  provider_key text NOT NULL,
  transaction_id uuid REFERENCES public.payment_transactions(id) ON DELETE SET NULL,
  subscription_id uuid REFERENCES public.payment_subscriptions(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked')),
  entitlement_keys text[] NOT NULL DEFAULT ARRAY[]::text[],
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.system_modules
  ADD COLUMN IF NOT EXISTS required_entitlement_key text;

CREATE INDEX IF NOT EXISTS idx_payment_mappings_plan ON public.payment_provider_plan_mappings(plan_id);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_user ON public.payment_transactions(user_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_subscriptions_user ON public.payment_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_plan_entitlements_user_status ON public.user_plan_entitlements(user_id, status, expires_at);

DROP TRIGGER IF EXISTS trg_payment_providers_updated_at ON public.payment_providers;
CREATE TRIGGER trg_payment_providers_updated_at
  BEFORE UPDATE ON public.payment_providers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_payment_plans_updated_at ON public.payment_plans;
CREATE TRIGGER trg_payment_plans_updated_at
  BEFORE UPDATE ON public.payment_plans
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_payment_provider_plan_mappings_updated_at ON public.payment_provider_plan_mappings;
CREATE TRIGGER trg_payment_provider_plan_mappings_updated_at
  BEFORE UPDATE ON public.payment_provider_plan_mappings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_payment_checkout_sessions_updated_at ON public.payment_checkout_sessions;
CREATE TRIGGER trg_payment_checkout_sessions_updated_at
  BEFORE UPDATE ON public.payment_checkout_sessions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_payment_transactions_updated_at ON public.payment_transactions;
CREATE TRIGGER trg_payment_transactions_updated_at
  BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_payment_subscriptions_updated_at ON public.payment_subscriptions;
CREATE TRIGGER trg_payment_subscriptions_updated_at
  BEFORE UPDATE ON public.payment_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_user_plan_entitlements_updated_at ON public.user_plan_entitlements;
CREATE TRIGGER trg_user_plan_entitlements_updated_at
  BEFORE UPDATE ON public.user_plan_entitlements
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('payments.read', 'Odczyt płatności', 'Dostęp do modułu płatności i listy transakcji.', 'Płatności'),
  ('payments.manage', 'Zarządzanie płatnościami', 'Zarządzanie planami, providerami i mapowaniami płatności.', 'Płatności'),
  ('payments.events.read', 'Odczyt eventów płatności', 'Dostęp do eventów webhooków płatniczych.', 'Płatności')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO public.role_permissions (role, permission_id)
SELECT 'super_admin'::public.app_role, id
FROM public.permissions
WHERE code IN ('payments.read', 'payments.manage', 'payments.events.read')
ON CONFLICT (role, permission_id) DO NOTHING;

INSERT INTO public.system_modules (key, name, description, nav_section, route_path, is_enabled, is_core, sort_order)
VALUES
  ('payments', 'Płatności', 'Panel użytkownika z planem, wsparciem i historią płatności.', 'user', '/payments', true, false, 45),
  ('payments_admin', 'Płatności admin', 'Konfiguracja providerów, planów i mapowań płatności.', 'admin', '/admin/settings/payments', true, false, 145)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  nav_section = EXCLUDED.nav_section,
  route_path = EXCLUDED.route_path,
  sort_order = EXCLUDED.sort_order;

INSERT INTO public.payment_providers (key, name, provider_type, is_enabled, public_config)
VALUES
  ('stripe', 'Stripe', 'stripe', false, '{}'::jsonb),
  ('buymeacoffee', 'Buy Me a Coffee', 'buymeacoffee', false, '{"support_url": ""}'::jsonb)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  provider_type = EXCLUDED.provider_type;

ALTER TABLE public.payment_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_provider_plan_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_plan_entitlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payment_providers_read" ON public.payment_providers;
CREATE POLICY "payment_providers_read" ON public.payment_providers
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "payment_providers_manage" ON public.payment_providers;
CREATE POLICY "payment_providers_manage" ON public.payment_providers
  FOR ALL TO authenticated
  USING (public.has_permission(auth.uid(), 'payments.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'payments.manage'));

DROP POLICY IF EXISTS "payment_plans_read" ON public.payment_plans;
CREATE POLICY "payment_plans_read" ON public.payment_plans
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "payment_plans_manage" ON public.payment_plans;
CREATE POLICY "payment_plans_manage" ON public.payment_plans
  FOR ALL TO authenticated
  USING (public.has_permission(auth.uid(), 'payments.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'payments.manage'));

DROP POLICY IF EXISTS "payment_mappings_read" ON public.payment_provider_plan_mappings;
CREATE POLICY "payment_mappings_read" ON public.payment_provider_plan_mappings
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "payment_mappings_manage" ON public.payment_provider_plan_mappings;
CREATE POLICY "payment_mappings_manage" ON public.payment_provider_plan_mappings
  FOR ALL TO authenticated
  USING (public.has_permission(auth.uid(), 'payments.manage'))
  WITH CHECK (public.has_permission(auth.uid(), 'payments.manage'));

DROP POLICY IF EXISTS "payment_checkout_sessions_own_read" ON public.payment_checkout_sessions;
CREATE POLICY "payment_checkout_sessions_own_read" ON public.payment_checkout_sessions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_permission(auth.uid(), 'payments.read'));

DROP POLICY IF EXISTS "payment_transactions_own_read" ON public.payment_transactions;
CREATE POLICY "payment_transactions_own_read" ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_permission(auth.uid(), 'payments.read'));

DROP POLICY IF EXISTS "payment_subscriptions_own_read" ON public.payment_subscriptions;
CREATE POLICY "payment_subscriptions_own_read" ON public.payment_subscriptions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_permission(auth.uid(), 'payments.read'));

DROP POLICY IF EXISTS "payment_events_admin_read" ON public.payment_events;
CREATE POLICY "payment_events_admin_read" ON public.payment_events
  FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'payments.events.read'));

DROP POLICY IF EXISTS "user_plan_entitlements_own_read" ON public.user_plan_entitlements;
CREATE POLICY "user_plan_entitlements_own_read" ON public.user_plan_entitlements
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_permission(auth.uid(), 'payments.read'));

CREATE OR REPLACE FUNCTION public.get_active_entitlement_keys(_user_id uuid)
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(array_agg(DISTINCT key), ARRAY[]::text[])
  FROM public.user_plan_entitlements entitlement
  CROSS JOIN LATERAL unnest(entitlement.entitlement_keys) AS key
  WHERE entitlement.user_id = _user_id
    AND (_user_id = auth.uid() OR public.has_permission(auth.uid(), 'payments.read'))
    AND entitlement.status = 'active'
    AND (entitlement.expires_at IS NULL OR entitlement.expires_at > now());
$$;

REVOKE ALL ON FUNCTION public.get_active_entitlement_keys(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_active_entitlement_keys(uuid) TO authenticated, service_role;
