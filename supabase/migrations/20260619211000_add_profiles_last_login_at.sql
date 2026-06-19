ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

CREATE OR REPLACE FUNCTION public.mark_profile_last_login()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  PERFORM set_config('app.profile_last_login_update', 'on', true);

  UPDATE public.profiles
  SET last_login_at = now()
  WHERE user_id = auth.uid();
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_profile_last_login() TO authenticated;

CREATE OR REPLACE FUNCTION public.prevent_direct_profile_last_login_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF OLD.last_login_at IS DISTINCT FROM NEW.last_login_at
     AND current_setting('app.profile_last_login_update', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Zmiana last_login_at wymaga zaufanej ścieżki backendowej';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_direct_profile_last_login_mutation ON public.profiles;
CREATE TRIGGER trg_prevent_direct_profile_last_login_mutation
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_profile_last_login_mutation();
