-- Setup config table
CREATE TABLE public.app_setup_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  db_type text NOT NULL DEFAULT 'postgres' CHECK (db_type IN ('postgres', 'supabase')),
  is_initialized boolean NOT NULL DEFAULT false,
  external_host text,
  external_port integer,
  external_db_name text,
  supabase_url text,
  initialized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_setup_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can read setup config"
  ON public.app_setup_config FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Super admins can manage setup config"
  ON public.app_setup_config FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role));

CREATE TRIGGER update_app_setup_config_updated_at
  BEFORE UPDATE ON public.app_setup_config
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Backups storage bucket (private)
INSERT INTO storage.buckets (id, name, public)
VALUES ('backups', 'backups', false);

CREATE POLICY "Super admins can read backups"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'backups' AND has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Super admins can upload backups"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'backups' AND has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Super admins can delete backups"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'backups' AND has_role(auth.uid(), 'super_admin'::app_role));