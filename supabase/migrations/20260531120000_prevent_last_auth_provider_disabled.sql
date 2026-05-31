-- Enforce the "at least one login method must stay enabled" invariant at the
-- database level. Previously this rule was only checked client-side in
-- AuthSettingsPage (validateProviderToggleSafety), so a direct PostgREST/REST
-- write could disable or delete the last enabled provider and lock everyone
-- out of the instance. This trigger makes the invariant non-bypassable.

CREATE OR REPLACE FUNCTION public.prevent_last_auth_provider_disabled()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _remaining integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.is_enabled = true AND NEW.is_enabled = false THEN
      SELECT COUNT(*) INTO _remaining
      FROM public.auth_providers
      WHERE is_enabled = true AND id <> NEW.id;

      IF _remaining = 0 THEN
        RAISE EXCEPTION 'Nie można wyłączyć ostatniej aktywnej metody logowania';
      END IF;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.is_enabled = true THEN
      SELECT COUNT(*) INTO _remaining
      FROM public.auth_providers
      WHERE is_enabled = true AND id <> OLD.id;

      IF _remaining = 0 THEN
        RAISE EXCEPTION 'Nie można usunąć ostatniej aktywnej metody logowania';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_last_auth_provider_disabled ON public.auth_providers;
CREATE TRIGGER trg_prevent_last_auth_provider_disabled
BEFORE UPDATE OR DELETE ON public.auth_providers
FOR EACH ROW EXECUTE FUNCTION public.prevent_last_auth_provider_disabled();
