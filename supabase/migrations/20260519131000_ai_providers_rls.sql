-- Phase 12: AI Providers Foundation — RLS policies

ALTER TABLE public.ai_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_provider_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_model_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_provider_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_provider_usage_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_provider_sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fx_rates ENABLE ROW LEVEL SECURITY;

-- ai_providers: SELECT for users with ai.providers.read permission
-- All writes are service_role only (Edge Function uses service_role client)
CREATE POLICY "ai_providers_select" ON public.ai_providers
  FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'ai.providers.read'));

CREATE POLICY "ai_providers_service_role_all" ON public.ai_providers
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ai_provider_models
CREATE POLICY "ai_provider_models_select" ON public.ai_provider_models
  FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'ai.providers.read'));

CREATE POLICY "ai_provider_models_service_role_all" ON public.ai_provider_models
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ai_model_pricing
CREATE POLICY "ai_model_pricing_select" ON public.ai_model_pricing
  FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'ai.pricing.read'));

CREATE POLICY "ai_model_pricing_service_role_all" ON public.ai_model_pricing
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ai_provider_budgets
CREATE POLICY "ai_provider_budgets_select" ON public.ai_provider_budgets
  FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'ai.budget.manage'));

CREATE POLICY "ai_provider_budgets_service_role_all" ON public.ai_provider_budgets
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ai_provider_usage_snapshots
CREATE POLICY "ai_provider_usage_snapshots_select" ON public.ai_provider_usage_snapshots
  FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'ai.providers.read'));

CREATE POLICY "ai_provider_usage_snapshots_service_role_all" ON public.ai_provider_usage_snapshots
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ai_provider_sync_jobs
CREATE POLICY "ai_provider_sync_jobs_select" ON public.ai_provider_sync_jobs
  FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'ai.providers.read'));

CREATE POLICY "ai_provider_sync_jobs_service_role_all" ON public.ai_provider_sync_jobs
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- fx_rates: readable by anyone with ai.pricing.read
CREATE POLICY "fx_rates_select" ON public.fx_rates
  FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'ai.pricing.read'));

CREATE POLICY "fx_rates_service_role_all" ON public.fx_rates
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
