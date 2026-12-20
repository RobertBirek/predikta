-- Same order as mutate_ai_provider and reserve_ai_attempt. The second
-- acquisition inside reserve_ai_attempt is reentrant within this transaction.
create or replace function public.reserve_lab_attempt(
  p_provider uuid,p_model text,p_feature text,p_reason text,p_bytes int,p_max int
) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_provider::text,73));
  perform 1 from public.ai_provider_budgets where provider_id=p_provider and period='monthly'
    and hard_limit_enabled and budget_amount_pln>0 and budget_amount_pln<=10 for share;
  if not found then return jsonb_build_object('error','quota_exceeded'); end if;
  return public.reserve_ai_attempt(p_provider,p_model,'lab_daily',p_reason,p_bytes,p_max);
end $$;
