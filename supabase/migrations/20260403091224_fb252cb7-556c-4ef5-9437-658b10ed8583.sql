
-- Fix 1: Restrict email_templates read to admins only
DROP POLICY IF EXISTS "Anyone can read email templates" ON public.email_templates;
CREATE POLICY "Admins can read email templates" ON public.email_templates
  FOR SELECT TO authenticated
  USING (is_admin(auth.uid()));

-- Fix 2: Prevent privilege escalation - admins can only assign roles up to their own level
DROP POLICY IF EXISTS "Admins can manage roles" ON public.user_roles;
CREATE POLICY "Admins can insert roles" ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (
    CASE
      WHEN has_role(auth.uid(), 'super_admin') THEN true
      WHEN is_admin(auth.uid()) THEN role != 'super_admin'
      ELSE false
    END
  );

DROP POLICY IF EXISTS "Admins can update roles" ON public.user_roles;
CREATE POLICY "Admins can update roles" ON public.user_roles
  FOR UPDATE TO authenticated
  USING (is_admin(auth.uid()))
  WITH CHECK (
    CASE
      WHEN has_role(auth.uid(), 'super_admin') THEN true
      WHEN is_admin(auth.uid()) THEN role != 'super_admin'
      ELSE false
    END
  );
