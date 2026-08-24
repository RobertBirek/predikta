-- Serialize each global count-before-mutation invariant. Without a shared
-- transaction lock, concurrent transactions can both observe the same last
-- eligible row and commit a state that violates the invariant.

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
    PERFORM pg_advisory_xact_lock(84224001);
    SELECT COUNT(*) INTO _count FROM public.user_roles WHERE role = 'super_admin'::public.app_role;
    IF _count <= 1 THEN
      RAISE EXCEPTION 'Nie można usunąć ostatniego super_admina';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.role = 'super_admin'::public.app_role AND NEW.role <> 'super_admin'::public.app_role THEN
    PERFORM pg_advisory_xact_lock(84224001);
    SELECT COUNT(*) INTO _count FROM public.user_roles WHERE role = 'super_admin'::public.app_role;
    IF _count <= 1 THEN
      RAISE EXCEPTION 'Nie można zmienić roli ostatniego super_admina';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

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
      PERFORM pg_advisory_xact_lock(84224002);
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
      PERFORM pg_advisory_xact_lock(84224002);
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
