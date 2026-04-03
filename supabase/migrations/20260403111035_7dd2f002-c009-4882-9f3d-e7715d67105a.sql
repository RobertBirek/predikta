
-- Allow authenticated users to read their own notification preferences from app_settings
CREATE POLICY "Users can read own notif prefs"
ON public.app_settings
FOR SELECT
TO authenticated
USING (key = 'notif_prefs_' || auth.uid()::text);

-- Allow authenticated users to insert their own notification preferences
CREATE POLICY "Users can insert own notif prefs"
ON public.app_settings
FOR INSERT
TO authenticated
WITH CHECK (key = 'notif_prefs_' || auth.uid()::text);

-- Allow authenticated users to update their own notification preferences
CREATE POLICY "Users can update own notif prefs"
ON public.app_settings
FOR UPDATE
TO authenticated
USING (key = 'notif_prefs_' || auth.uid()::text)
WITH CHECK (key = 'notif_prefs_' || auth.uid()::text);
