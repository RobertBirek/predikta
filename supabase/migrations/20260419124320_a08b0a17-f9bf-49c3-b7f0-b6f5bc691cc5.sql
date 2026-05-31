-- ============================================================
-- Phase 2 C-05: Contract alignment for branding/webhooks/settings history
-- ============================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='branding_themes' AND column_name='color_data'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='branding_themes' AND column_name='tokens_json'
  ) THEN
    ALTER TABLE public.branding_themes RENAME COLUMN color_data TO tokens_json;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='webhooks' AND column_name='secret'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='webhooks' AND column_name='secret_legacy'
  ) THEN
    ALTER TABLE public.webhooks RENAME COLUMN secret TO secret_legacy;
  END IF;
END $$;

ALTER TABLE public.webhooks ADD COLUMN IF NOT EXISTS secret_ref text;

DO $$
DECLARE
  _row record;
  _secret_id uuid;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='webhooks' AND column_name='secret_legacy'
  ) THEN
    FOR _row IN
      SELECT id, secret_legacy FROM public.webhooks
      WHERE secret_ref IS NULL AND secret_legacy IS NOT NULL AND btrim(secret_legacy) <> ''
    LOOP
      IF _row.secret_legacy ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        AND EXISTS (SELECT 1 FROM vault.secrets WHERE id = _row.secret_legacy::uuid)
      THEN
        UPDATE public.webhooks SET secret_ref = _row.secret_legacy WHERE id = _row.id;
      ELSE
        _secret_id := vault.create_secret(
          _row.secret_legacy,
          format('webhook_secret_%s_%s', _row.id::text, replace(gen_random_uuid()::text, '-', '')),
          'Webhook signing secret'
        );
        UPDATE public.webhooks SET secret_ref = _secret_id::text WHERE id = _row.id;
      END IF;
    END LOOP;
  END IF;
END $$;

ALTER TABLE public.webhooks DROP COLUMN IF EXISTS secret_legacy;

CREATE OR REPLACE FUNCTION public.normalize_webhook_secret_ref()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, vault AS $$
DECLARE
  _normalized text;
  _secret_id uuid;
BEGIN
  _normalized := NULLIF(btrim(COALESCE(NEW.secret_ref, '')), '');
  IF _normalized IS NULL THEN
    NEW.secret_ref := NULL;
    RETURN NEW;
  END IF;
  IF _normalized ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND EXISTS (SELECT 1 FROM vault.secrets WHERE id = _normalized::uuid) THEN
    NEW.secret_ref := _normalized;
    RETURN NEW;
  END IF;
  _secret_id := vault.create_secret(
    _normalized,
    format('webhook_secret_%s_%s', COALESCE(NEW.id::text, gen_random_uuid()::text), replace(gen_random_uuid()::text, '-', '')),
    'Webhook signing secret'
  );
  NEW.secret_ref := _secret_id::text;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_webhook_secret_ref ON public.webhooks;
CREATE TRIGGER trg_normalize_webhook_secret_ref
  BEFORE INSERT OR UPDATE OF secret_ref ON public.webhooks
  FOR EACH ROW EXECUTE FUNCTION public.normalize_webhook_secret_ref();

CREATE OR REPLACE FUNCTION public.get_webhook_secret(_secret_ref text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, vault AS $$
DECLARE _secret text;
BEGIN
  IF _secret_ref IS NULL OR btrim(_secret_ref) = '' THEN RETURN NULL; END IF;
  IF _secret_ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN RETURN NULL; END IF;
  SELECT secret INTO _secret FROM vault.decrypted_secrets WHERE id = _secret_ref::uuid LIMIT 1;
  RETURN _secret;
END;
$$;

REVOKE ALL ON FUNCTION public.get_webhook_secret(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_webhook_secret(text) TO service_role;

CREATE OR REPLACE FUNCTION public.audit_webhook_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _action text; _entity_id text; _details jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'INSERT' THEN
    _action := 'webhook.created'; _entity_id := NEW.id::text;
    _details := jsonb_build_object('name', NEW.name, 'url', NEW.url, 'events', NEW.events, 'is_active', NEW.is_active);
  ELSIF TG_OP = 'UPDATE' THEN
    _action := 'webhook.updated'; _entity_id := NEW.id::text;
    _details := jsonb_build_object('old', to_jsonb(OLD) - 'secret_ref', 'new', to_jsonb(NEW) - 'secret_ref');
  ELSE
    _action := 'webhook.deleted'; _entity_id := OLD.id::text;
    _details := jsonb_build_object('name', OLD.name, 'url', OLD.url, 'events', OLD.events, 'is_active', OLD.is_active);
  END IF;
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), _action, 'webhook', _entity_id, _details);
  RETURN COALESCE(NEW, OLD);
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='app_settings_history')
    AND NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='setting_history') THEN
    ALTER TABLE public.app_settings_history RENAME TO setting_history;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='setting_history') THEN
    ALTER TABLE public.setting_history ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Admins can read settings history" ON public.setting_history;
    CREATE POLICY "Admins can read settings history" ON public.setting_history
      FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));
    DROP POLICY IF EXISTS "System can insert settings history" ON public.setting_history;
    CREATE POLICY "System can insert settings history" ON public.setting_history
      FOR INSERT TO authenticated WITH CHECK (changed_by = auth.uid());
  END IF;
END $$;

ALTER INDEX IF EXISTS public.idx_app_settings_history_key RENAME TO idx_setting_history_key;
ALTER INDEX IF EXISTS public.idx_app_settings_history_changed_at RENAME TO idx_setting_history_changed_at;

CREATE OR REPLACE FUNCTION public.log_settings_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.value IS DISTINCT FROM OLD.value THEN
      INSERT INTO public.setting_history (setting_key, old_value, new_value, changed_by, source)
      VALUES (NEW.key, OLD.value, NEW.value, auth.uid(), 'update');
      INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
      VALUES (auth.uid(), 'settings.updated', 'app_settings', NEW.key,
        jsonb_build_object('key', NEW.key, 'old_value', OLD.value, 'new_value', NEW.value));
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'INSERT' THEN
    INSERT INTO public.setting_history (setting_key, old_value, new_value, changed_by, source)
    VALUES (NEW.key, NULL, NEW.value, auth.uid(), 'insert');
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (auth.uid(), 'settings.updated', 'app_settings', NEW.key,
      jsonb_build_object('key', NEW.key, 'old_value', NULL, 'new_value', NEW.value));
    RETURN NEW;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- ============================================================
-- Phase 2 C-08: SMTP vault helper for backend handshake tests
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_smtp_password_for_runtime()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, vault AS $$
DECLARE _password text;
BEGIN
  SELECT secret INTO _password FROM vault.decrypted_secrets
  WHERE name = 'smtp_password'
  ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST LIMIT 1;
  RETURN _password;
END;
$$;

REVOKE ALL ON FUNCTION public.get_smtp_password_for_runtime() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_smtp_password_for_runtime() TO service_role;

-- ============================================================
-- Phase 2 C-07: Webhook runtime retry/timeout contract
-- ============================================================

ALTER TABLE public.webhooks ADD COLUMN IF NOT EXISTS timeout_seconds integer NOT NULL DEFAULT 10;
ALTER TABLE public.webhooks ADD COLUMN IF NOT EXISTS retry_count integer NOT NULL DEFAULT 3;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='webhooks_timeout_seconds_check' AND conrelid='public.webhooks'::regclass) THEN
    ALTER TABLE public.webhooks ADD CONSTRAINT webhooks_timeout_seconds_check CHECK (timeout_seconds BETWEEN 1 AND 30);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='webhooks_retry_count_check' AND conrelid='public.webhooks'::regclass) THEN
    ALTER TABLE public.webhooks ADD CONSTRAINT webhooks_retry_count_check CHECK (retry_count BETWEEN 0 AND 10);
  END IF;
END $$;

ALTER TABLE public.webhook_logs ADD COLUMN IF NOT EXISTS attempt_number integer;
ALTER TABLE public.webhook_logs ADD COLUMN IF NOT EXISTS is_success boolean;
UPDATE public.webhook_logs SET attempt_number = 1 WHERE attempt_number IS NULL;
ALTER TABLE public.webhook_logs ALTER COLUMN attempt_number SET NOT NULL;
UPDATE public.webhook_logs SET is_success = success WHERE is_success IS NULL;

-- ============================================================
-- Phase 2 C-11: migration_jobs ready_for_cutover status
-- ============================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='migration_jobs') THEN
    ALTER TABLE public.migration_jobs DROP CONSTRAINT IF EXISTS migration_jobs_status_check;
    ALTER TABLE public.migration_jobs ADD CONSTRAINT migration_jobs_status_check
      CHECK (status IN ('pending','running','ready_for_cutover','succeeded','failed','cancelled'));
  END IF;
END $$;

-- ============================================================
-- Phase 2 C-14: Performance indexes
-- ============================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='backup_catalog') THEN
    CREATE INDEX IF NOT EXISTS idx_backup_catalog_created_at ON public.backup_catalog(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_backup_catalog_app_version ON public.backup_catalog(app_version);
    CREATE INDEX IF NOT EXISTS idx_backup_catalog_is_default_template ON public.backup_catalog(is_default_template) WHERE is_default_template = true;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='restore_jobs') THEN
    CREATE INDEX IF NOT EXISTS idx_restore_jobs_status ON public.restore_jobs(status);
    CREATE INDEX IF NOT EXISTS idx_restore_jobs_requested_at ON public.restore_jobs(requested_at DESC);
    CREATE INDEX IF NOT EXISTS idx_restore_jobs_backup_id ON public.restore_jobs(backup_id);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='migration_jobs') THEN
    CREATE INDEX IF NOT EXISTS idx_migration_jobs_status ON public.migration_jobs(status);
    CREATE INDEX IF NOT EXISTS idx_migration_jobs_requested_at ON public.migration_jobs(requested_at DESC);
  END IF;
END $$;