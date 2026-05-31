-- Extend audit_table_change to also write to setting_history for full-shape
-- settings tables. setting_domain = TG_TABLE_NAME, setting_key = row id.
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
  _source text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  CASE TG_TABLE_NAME
    WHEN 'smtp_settings' THEN
      _action_prefix := 'smtp';
      _entity_type := 'smtp_settings';
      _sensitive_keys := ARRAY['password'];
    WHEN 'branding_settings' THEN
      _action_prefix := 'branding';
      _entity_type := 'branding_settings';
    WHEN 'auth_providers' THEN
      _action_prefix := 'auth_provider';
      _entity_type := 'auth_providers';
      _sensitive_keys := ARRAY['config'];
    WHEN 'registration_settings' THEN
      _action_prefix := 'registration';
      _entity_type := 'registration_settings';
    ELSE
      _action_prefix := TG_TABLE_NAME;
      _entity_type := TG_TABLE_NAME;
  END CASE;

  IF TG_OP = 'INSERT' THEN
    _action := _action_prefix || '.created';
    _source := 'insert';
    _entity_id := NEW.id::text;
    _new := to_jsonb(NEW);
    FOREACH _k IN ARRAY _sensitive_keys LOOP
      _new := _new - _k;
    END LOOP;
    _details := jsonb_build_object('new', _new);
  ELSIF TG_OP = 'UPDATE' THEN
    IF to_jsonb(NEW) - 'updated_at' IS NOT DISTINCT FROM to_jsonb(OLD) - 'updated_at' THEN
      RETURN NEW;
    END IF;
    _action := CASE
      WHEN _action_prefix = 'registration' THEN 'settings.updated'
      ELSE _action_prefix || '.updated'
    END;
    _source := 'update';
    _entity_id := NEW.id::text;
    _old := to_jsonb(OLD);
    _new := to_jsonb(NEW);
    FOREACH _k IN ARRAY _sensitive_keys LOOP
      _old := _old - _k;
      _new := _new - _k;
    END LOOP;
    _details := jsonb_build_object('old', _old, 'new', _new);
  ELSE
    _action := _action_prefix || '.deleted';
    _source := 'delete';
    _entity_id := OLD.id::text;
    _old := to_jsonb(OLD);
    FOREACH _k IN ARRAY _sensitive_keys LOOP
      _old := _old - _k;
    END LOOP;
    _details := jsonb_build_object('old', _old);
  END IF;

  -- 1) Audit log entry
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid),
          _action, _entity_type, _entity_id, _details);

  -- 2) Settings history entry (per-domain timeline)
  INSERT INTO public.setting_history (setting_domain, setting_key, old_value, new_value, changed_by, source)
  VALUES (TG_TABLE_NAME, _entity_id, _old, _new, auth.uid(), _source);

  RETURN COALESCE(NEW, OLD);
END;
$$;
