-- Backup / Restore Manager core schema

CREATE TABLE IF NOT EXISTS public.app_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_version text NOT NULL,
  db_schema_version text NOT NULL,
  backup_format_version text NOT NULL,
  git_commit text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_app_releases_unique
  ON public.app_releases (app_version, db_schema_version, backup_format_version);

CREATE TABLE IF NOT EXISTS public.backup_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_key text NOT NULL UNIQUE,
  label text NOT NULL,
  backup_type text NOT NULL DEFAULT 'full',
  storage_path text NOT NULL,
  manifest_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  app_version text NOT NULL,
  db_schema_version text NOT NULL,
  source_kind text NOT NULL,
  includes_roles boolean NOT NULL DEFAULT true,
  includes_schema boolean NOT NULL DEFAULT true,
  includes_data boolean NOT NULL DEFAULT true,
  includes_storage boolean NOT NULL DEFAULT true,
  is_default_template boolean NOT NULL DEFAULT false,
  checksum_sha256 text,
  size_bytes bigint,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_backup_catalog_created_at
  ON public.backup_catalog (created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_backup_catalog_default_template_context
  ON public.backup_catalog (app_version, db_schema_version)
  WHERE is_default_template = true;

CREATE TABLE IF NOT EXISTS public.restore_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_id uuid NOT NULL REFERENCES public.backup_catalog(id) ON DELETE CASCADE,
  target_profile_id uuid,
  mode text NOT NULL DEFAULT 'backend_worker',
  status text NOT NULL,
  preflight_result_json jsonb,
  result_json jsonb,
  requested_by uuid NOT NULL REFERENCES auth.users(id),
  requested_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_restore_jobs_requested_at
  ON public.restore_jobs (requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_restore_jobs_status
  ON public.restore_jobs (status);

ALTER TABLE public.app_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restore_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read app releases" ON public.app_releases;
CREATE POLICY "Admins can read app releases"
  ON public.app_releases FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can manage app releases" ON public.app_releases;
CREATE POLICY "Admins can manage app releases"
  ON public.app_releases FOR ALL
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can read backup catalog" ON public.backup_catalog;
CREATE POLICY "Admins can read backup catalog"
  ON public.backup_catalog FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can manage backup catalog" ON public.backup_catalog;
CREATE POLICY "Admins can manage backup catalog"
  ON public.backup_catalog FOR ALL
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can read restore jobs" ON public.restore_jobs;
CREATE POLICY "Admins can read restore jobs"
  ON public.restore_jobs FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  );

DROP POLICY IF EXISTS "Admins can manage restore jobs" ON public.restore_jobs;
CREATE POLICY "Admins can manage restore jobs"
  ON public.restore_jobs FOR ALL
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  );
