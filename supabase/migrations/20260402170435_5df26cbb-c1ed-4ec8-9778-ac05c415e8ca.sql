
INSERT INTO storage.buckets (id, name, public) VALUES ('branding', 'branding', true);

CREATE POLICY "Anyone can view branding files" ON storage.objects FOR SELECT USING (bucket_id = 'branding');

CREATE POLICY "Super admins can upload branding files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'branding' AND public.has_role(auth.uid(), 'super_admin'::public.app_role));

CREATE POLICY "Super admins can update branding files" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'branding' AND public.has_role(auth.uid(), 'super_admin'::public.app_role));

CREATE POLICY "Super admins can delete branding files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'branding' AND public.has_role(auth.uid(), 'super_admin'::public.app_role));
