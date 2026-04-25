
-- =====================================================================
-- Security hardening migration
-- =====================================================================

-- 1) app_setup_config: stop exposing infrastructure details to anon.
--    Replace anon SELECT policy with a SECURITY DEFINER RPC that returns
--    only the boolean initialization status.
DROP POLICY IF EXISTS "Anonymous can read setup status" ON public.app_setup_config;

CREATE OR REPLACE FUNCTION public.get_setup_status()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_initialized FROM public.app_setup_config ORDER BY created_at ASC LIMIT 1),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.get_setup_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_setup_status() TO anon, authenticated;

-- 2) user_roles: prevent privilege escalation by self-insert/self-update
--    Non-super-admins must never be able to create or modify a role row
--    targeting their own user_id.
DROP POLICY IF EXISTS "Admins can insert roles" ON public.user_roles;
CREATE POLICY "Admins can insert roles"
  ON public.user_roles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    CASE
      WHEN has_role(auth.uid(), 'super_admin'::app_role) THEN (user_id <> auth.uid())
      WHEN is_admin(auth.uid()) THEN (role <> 'super_admin'::app_role AND user_id <> auth.uid())
      ELSE false
    END
  );

-- (UPDATE policy already enforces user_id <> auth.uid(); leave intact.)

-- 3) app_settings: harden user notification preference writes with a
--    column-level CHECK so users cannot exploit the policy to write
--    arbitrary keys via key-format ambiguity.
ALTER TABLE public.app_settings
  DROP CONSTRAINT IF EXISTS app_settings_notif_prefs_key_format_chk;

ALTER TABLE public.app_settings
  ADD CONSTRAINT app_settings_notif_prefs_key_format_chk
  CHECK (
    key NOT LIKE 'notif_prefs_%'
    OR key ~ '^notif_prefs_[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  );

-- 4) Realtime publication: remove audit_logs from broadcast.
--    audit_logs is not consumed via realtime in the app, and broadcasting
--    these events expands the attack surface unnecessarily. notifications
--    remains published; its existing per-user SELECT RLS gates delivery.
ALTER PUBLICATION supabase_realtime DROP TABLE public.audit_logs;
