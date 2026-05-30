-- Security hardening: settings history, audit triggers and guardrails

CREATE TABLE IF NOT EXISTS public.app_settings_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key text NOT NULL,
  old_value jsonb,
  new_value jsonb,
  changed_by uuid,
  changed_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'app_settings_trigger'
);

ALTER TABLE public.app_settings_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read settings history" ON public.app_settings_history;
CREATE POLICY "Admins can read settings history"
  ON public.app_settings_history
  FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "System can insert settings history" ON public.app_settings_history;
CREATE POLICY "System can insert settings history"
  ON public.app_settings_history
  FOR INSERT
  TO authenticated
  WITH CHECK (changed_by = auth.uid());

CREATE INDEX IF NOT EXISTS idx_app_settings_history_key ON public.app_settings_history(setting_key);
CREATE INDEX IF NOT EXISTS idx_app_settings_history_changed_at ON public.app_settings_history(changed_at DESC);

CREATE OR REPLACE FUNCTION public.log_settings_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.value IS DISTINCT FROM OLD.value THEN
      INSERT INTO public.app_settings_history (setting_key, old_value, new_value, changed_by, source)
      VALUES (NEW.key, OLD.value, NEW.value, auth.uid(), 'update');

      INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
      VALUES (
        auth.uid(),
        'settings.updated',
        'app_settings',
        NEW.key,
        jsonb_build_object('key', NEW.key, 'old_value', OLD.value, 'new_value', NEW.value)
      );
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'INSERT' THEN
    INSERT INTO public.app_settings_history (setting_key, old_value, new_value, changed_by, source)
    VALUES (NEW.key, NULL, NEW.value, auth.uid(), 'insert');

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (
      auth.uid(),
      'settings.updated',
      'app_settings',
      NEW.key,
      jsonb_build_object('key', NEW.key, 'old_value', NULL, 'new_value', NEW.value)
    );
    RETURN NEW;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_log_settings_change ON public.app_settings;
CREATE TRIGGER trg_log_settings_change
AFTER INSERT OR UPDATE ON public.app_settings
FOR EACH ROW
WHEN (NEW.key IN ('mfa_enabled', 'mfa_enforced_for_admins', 'mfa_enforced_for_all', 'maintenance_mode'))
EXECUTE FUNCTION public.log_settings_change();

CREATE OR REPLACE FUNCTION public.audit_webhook_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _action text;
  _entity_id text;
  _details jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'INSERT' THEN
    _action := 'webhook.created';
    _entity_id := NEW.id::text;
    _details := jsonb_build_object('name', NEW.name, 'url', NEW.url, 'events', NEW.events, 'is_active', NEW.is_active);
  ELSIF TG_OP = 'UPDATE' THEN
    _action := 'webhook.updated';
    _entity_id := NEW.id::text;
    _details := jsonb_build_object('old', to_jsonb(OLD) - 'secret', 'new', to_jsonb(NEW) - 'secret');
  ELSE
    _action := 'webhook.deleted';
    _entity_id := OLD.id::text;
    _details := jsonb_build_object('name', OLD.name, 'url', OLD.url, 'events', OLD.events, 'is_active', OLD.is_active);
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), _action, 'webhook', _entity_id, _details);

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_webhook_change ON public.webhooks;
CREATE TRIGGER trg_audit_webhook_change
AFTER INSERT OR UPDATE OR DELETE ON public.webhooks
FOR EACH ROW EXECUTE FUNCTION public.audit_webhook_change();

CREATE OR REPLACE FUNCTION public.audit_role_permission_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _permission_code text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    SELECT code INTO _permission_code FROM public.permissions WHERE id = OLD.permission_id;
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (auth.uid(), 'permission.removed', 'role_permission', OLD.role::text, jsonb_build_object('role', OLD.role, 'permission_code', _permission_code));
    RETURN OLD;
  END IF;

  SELECT code INTO _permission_code FROM public.permissions WHERE id = NEW.permission_id;
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), 'permission.granted', 'role_permission', NEW.role::text, jsonb_build_object('role', NEW.role, 'permission_code', _permission_code));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_role_permission_change ON public.role_permissions;
CREATE TRIGGER trg_audit_role_permission_change
AFTER INSERT OR DELETE ON public.role_permissions
FOR EACH ROW EXECUTE FUNCTION public.audit_role_permission_change();

CREATE OR REPLACE FUNCTION public.prevent_last_super_admin_loss()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _count integer;
BEGIN
  IF TG_OP = 'DELETE' AND OLD.role = 'super_admin'::public.app_role THEN
    SELECT COUNT(*) INTO _count FROM public.user_roles WHERE role = 'super_admin'::public.app_role;
    IF _count <= 1 THEN
      RAISE EXCEPTION 'Nie można usunąć ostatniego super_admina';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.role = 'super_admin'::public.app_role AND NEW.role <> 'super_admin'::public.app_role THEN
    SELECT COUNT(*) INTO _count FROM public.user_roles WHERE role = 'super_admin'::public.app_role;
    IF _count <= 1 THEN
      RAISE EXCEPTION 'Nie można zmienić roli ostatniego super_admina';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_last_super_admin_loss ON public.user_roles;
CREATE TRIGGER trg_prevent_last_super_admin_loss
BEFORE DELETE OR UPDATE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.prevent_last_super_admin_loss();

CREATE OR REPLACE FUNCTION public.prevent_critical_permission_removal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _code text;
BEGIN
  SELECT code INTO _code FROM public.permissions WHERE id = OLD.permission_id;

  IF OLD.role IN ('super_admin'::public.app_role, 'admin'::public.app_role)
     AND _code IN ('settings.read', 'users.read', 'roles.read') THEN
    RAISE EXCEPTION 'Nie można odebrać krytycznego uprawnienia dla roli %', OLD.role;
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_critical_permission_removal ON public.role_permissions;
CREATE TRIGGER trg_prevent_critical_permission_removal
BEFORE DELETE ON public.role_permissions
FOR EACH ROW EXECUTE FUNCTION public.prevent_critical_permission_removal();
