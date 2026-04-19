-- ==========================================
-- Webhooks: normalize secret_ref BEFORE insert/update
-- ==========================================
DROP TRIGGER IF EXISTS trg_webhooks_normalize_secret_ref ON public.webhooks;
CREATE TRIGGER trg_webhooks_normalize_secret_ref
  BEFORE INSERT OR UPDATE OF secret_ref ON public.webhooks
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_webhook_secret_ref();

-- ==========================================
-- Webhooks: audit AFTER insert/update/delete
-- ==========================================
DROP TRIGGER IF EXISTS trg_webhooks_audit ON public.webhooks;
CREATE TRIGGER trg_webhooks_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.webhooks
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_webhook_change();

-- ==========================================
-- Webhooks: keep updated_at fresh
-- ==========================================
DROP TRIGGER IF EXISTS trg_webhooks_updated_at ON public.webhooks;
CREATE TRIGGER trg_webhooks_updated_at
  BEFORE UPDATE ON public.webhooks
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ==========================================
-- App settings: log every change to setting_history + audit_logs
-- ==========================================
DROP TRIGGER IF EXISTS trg_app_settings_log ON public.app_settings;
CREATE TRIGGER trg_app_settings_log
  AFTER INSERT OR UPDATE ON public.app_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.log_settings_change();

-- ==========================================
-- App settings: keep updated_at fresh
-- ==========================================
DROP TRIGGER IF EXISTS trg_app_settings_updated_at ON public.app_settings;
CREATE TRIGGER trg_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();