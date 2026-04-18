CREATE POLICY "Anonymous can read setup status"
ON public.app_setup_config
FOR SELECT
TO anon
USING (true);