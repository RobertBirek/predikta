-- Kontrakt testów integracyjnych wymaga odmowy SELECT także dla pustej tabeli.
revoke select on public.admin_notifications, public.webhook_automations, public.webhook_automation_logs,
 public.payment_providers, public.payment_plans, public.payment_transactions,
 public.user_plan_entitlements, public.api_keys from anon;
