-- Notification records are user-owned. Authenticated users may never create
-- notifications for another account; trusted server paths use service_role.
DROP POLICY IF EXISTS "System can insert notifications" ON public.notifications;

CREATE POLICY "Users can insert own notifications"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);
