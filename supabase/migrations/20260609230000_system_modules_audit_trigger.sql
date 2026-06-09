-- Audit system module state changes at database layer.

CREATE OR REPLACE FUNCTION public.audit_system_module_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF to_jsonb(NEW) - 'updated_at' IS NOT DISTINCT FROM to_jsonb(OLD) - 'updated_at' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    'system_module.updated',
    'system_module',
    NEW.id::text,
    jsonb_build_object(
      'module_key', NEW.key,
      'module_name', NEW.name,
      'old', to_jsonb(OLD),
      'new', to_jsonb(NEW)
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_system_module_change ON public.system_modules;
CREATE TRIGGER trg_audit_system_module_change
  AFTER UPDATE ON public.system_modules
  FOR EACH ROW EXECUTE FUNCTION public.audit_system_module_change();
