-- Phase 2 C-11: Extend migration_jobs status contract for cutover flow

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'migration_jobs'
  ) THEN
    ALTER TABLE public.migration_jobs
      DROP CONSTRAINT IF EXISTS migration_jobs_status_check;

    ALTER TABLE public.migration_jobs
      ADD CONSTRAINT migration_jobs_status_check
      CHECK (status IN ('queued', 'running', 'ready_for_cutover', 'succeeded', 'failed', 'cancelled'));
  END IF;
END $$;
