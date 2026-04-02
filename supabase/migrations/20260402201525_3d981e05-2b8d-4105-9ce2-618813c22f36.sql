DROP POLICY "Authenticated users can read app settings" ON app_settings;
CREATE POLICY "Admins can read app settings" ON app_settings
  FOR SELECT TO authenticated
  USING (is_admin(auth.uid()));