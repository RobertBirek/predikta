-- Phase 12b: AI Models — RLS for registry and usage ledger
-- SELECT gated by permission; all writes via service_role (Edge Function).

ALTER TABLE public.ai_model_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_model_usage ENABLE ROW LEVEL SECURITY;

-- ai_model_registry: readable with ai.providers.read
CREATE POLICY "ai_model_registry_select" ON public.ai_model_registry
  FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'ai.providers.read'));

CREATE POLICY "ai_model_registry_service_role_all" ON public.ai_model_registry
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ai_model_usage: readable with ai.usage.read
CREATE POLICY "ai_model_usage_select" ON public.ai_model_usage
  FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'ai.usage.read'));

CREATE POLICY "ai_model_usage_service_role_all" ON public.ai_model_usage
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
