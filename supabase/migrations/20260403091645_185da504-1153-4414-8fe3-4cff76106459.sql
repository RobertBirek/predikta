
-- Fix: Prevent admins from updating their own role record
DROP POLICY IF EXISTS "Admins can update roles" ON public.user_roles;
CREATE POLICY "Admins can update roles" ON public.user_roles
  FOR UPDATE TO authenticated
  USING (is_admin(auth.uid()) AND user_id != auth.uid())
  WITH CHECK (
    CASE
      WHEN has_role(auth.uid(), 'super_admin') THEN true
      WHEN is_admin(auth.uid()) THEN role != 'super_admin'
      ELSE false
    END
  );
