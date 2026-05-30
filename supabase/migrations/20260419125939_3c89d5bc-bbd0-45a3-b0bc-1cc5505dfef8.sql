-- Generic audit trigger function for full-shape settings tables.
-- Maps TG_TABLE_NAME -> action prefix and strips sensitive fields from details.
CREATE OR REPLACE FUNCTION public.audit_table_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _action_prefix text;
  _entity_type text;
  _action text;
  _entity_id text;
  _old jsonb;
  _new jsonb;
  _details jsonb;
  _sensitive_keys text[] := ARRAY[]::text[];
  _k text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Map table -> action prefix / entity type / sensitive fields to redact.
  CASE TG_TABLE_NAME
    WHEN 'smtp_settings' THEN
      _action_prefix := 'smtp';
      _entity_type := 'smtp_settings';
      -- smtp_settings has no password column (stored in Vault), but keep guard.
      _sensitive_keys := ARRAY['password'];
    WHEN 'branding_settings' THEN
      _action_prefix := 'branding';
      _entity_type := 'branding_settings';
    WHEN 'auth_providers' THEN
      _action_prefix := 'auth_provider';
      _entity_type := 'auth_providers';
      _sensitive_keys := ARRAY['config']; -- may contain client secrets
    WHEN 'registration_settings' THEN
      _action_prefix := 'registration';
      _entity_type := 'registration_settings';
    ELSE
      _action_prefix := TG_TABLE_NAME;
      _entity_type := TG_TABLE_NAME;
  END CASE;

  IF TG_OP = 'INSERT' THEN
    _action := _action_prefix || '.created';
    _entity_id := NEW.id::text;
    _new := to_jsonb(NEW);
    FOREACH _k IN ARRAY _sensitive_keys LOOP
      _new := _new - _k;
    END LOOP;
    _details := jsonb_build_object('new', _new);
  ELSIF TG_OP = 'UPDATE' THEN
    -- Skip noise: nothing changed beyond updated_at.
    IF to_jsonb(NEW) - 'updated_at' IS NOT DISTINCT FROM to_jsonb(OLD) - 'updated_at' THEN
      RETURN NEW;
    END IF;
    _action := CASE
      WHEN _action_prefix = 'registration' THEN 'settings.updated'
      ELSE _action_prefix || '.updated'
    END;
    _entity_id := NEW.id::text;
    _old := to_jsonb(OLD);
    _new := to_jsonb(NEW);
    FOREACH _k IN ARRAY _sensitive_keys LOOP
      _old := _old - _k;
      _new := _new - _k;
    END LOOP;
    _details := jsonb_build_object('old', _old, 'new', _new);
  ELSE -- DELETE
    _action := _action_prefix || '.deleted';
    _entity_id := OLD.id::text;
    _old := to_jsonb(OLD);
    FOREACH _k IN ARRAY _sensitive_keys LOOP
      _old := _old - _k;
    END LOOP;
    _details := jsonb_build_object('old', _old);
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid),
          _action, _entity_type, _entity_id, _details);

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- smtp_settings -----------------------------------------------------------
DROP TRIGGER IF EXISTS trg_smtp_settings_audit ON public.smtp_settings;
CREATE TRIGGER trg_smtp_settings_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.smtp_settings
  FOR EACH ROW EXECUTE FUNCTION public.audit_table_change();

DROP TRIGGER IF EXISTS trg_smtp_settings_updated_at ON public.smtp_settings;
CREATE TRIGGER trg_smtp_settings_updated_at
  BEFORE UPDATE ON public.smtp_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- branding_settings -------------------------------------------------------
DROP TRIGGER IF EXISTS trg_branding_settings_audit ON public.branding_settings;
CREATE TRIGGER trg_branding_settings_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.branding_settings
  FOR EACH ROW EXECUTE FUNCTION public.audit_table_change();

DROP TRIGGER IF EXISTS trg_branding_settings_updated_at ON public.branding_settings;
CREATE TRIGGER trg_branding_settings_updated_at
  BEFORE UPDATE ON public.branding_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- auth_providers ----------------------------------------------------------
DROP TRIGGER IF EXISTS trg_auth_providers_audit ON public.auth_providers;
CREATE TRIGGER trg_auth_providers_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.auth_providers
  FOR EACH ROW EXECUTE FUNCTION public.audit_table_change();

DROP TRIGGER IF EXISTS trg_auth_providers_updated_at ON public.auth_providers;
CREATE TRIGGER trg_auth_providers_updated_at
  BEFORE UPDATE ON public.auth_providers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- registration_settings ---------------------------------------------------
DROP TRIGGER IF EXISTS trg_registration_settings_audit ON public.registration_settings;
CREATE TRIGGER trg_registration_settings_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.registration_settings
  FOR EACH ROW EXECUTE FUNCTION public.audit_table_change();

DROP TRIGGER IF EXISTS trg_registration_settings_updated_at ON public.registration_settings;
CREATE TRIGGER trg_registration_settings_updated_at
  BEFORE UPDATE ON public.registration_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
