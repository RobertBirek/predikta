
DROP POLICY "System can insert notifications" ON public.notifications;
CREATE POLICY "Admins or self can insert notifications"
  ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR is_admin(auth.uid()));
