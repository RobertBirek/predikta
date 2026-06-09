-- Audit WidgetLab theme imports at database layer.

CREATE OR REPLACE FUNCTION public.audit_widgetlab_theme_import()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor_id uuid := auth.uid();
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  IF _actor_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF COALESCE(NEW.source, '') <> 'widgetlab' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
  VALUES (
    _actor_id,
    'branding_theme.imported',
    'branding_themes',
    NEW.id::text,
    jsonb_build_object(
      'source', NEW.source,
      'theme_name', NEW.name,
      'target_mode', COALESCE(NEW.source_meta->>'target_mode', 'unknown'),
      'original_name', COALESCE(NEW.source_meta->>'original_name', NEW.name),
      'original_slug', NEW.source_meta->>'original_slug',
      'theme_type', NEW.source_meta->>'theme_type'
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_widgetlab_theme_import ON public.branding_themes;
CREATE TRIGGER trg_audit_widgetlab_theme_import
  AFTER INSERT ON public.branding_themes
  FOR EACH ROW EXECUTE FUNCTION public.audit_widgetlab_theme_import();
