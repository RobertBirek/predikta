-- Phase 2 C-14: Indexes for backup/restore/migration tables without duplicates

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'backup_catalog'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'backup_catalog'
        AND indexdef ILIKE '%(created_at DESC)%'
    ) THEN
      CREATE INDEX idx_backup_catalog_created_at ON public.backup_catalog (created_at DESC);
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'backup_catalog'
        AND indexdef ILIKE '%(backup_type)%'
    ) THEN
      CREATE INDEX idx_backup_catalog_status ON public.backup_catalog (backup_type);
    END IF;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'restore_jobs'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'restore_jobs'
        AND indexdef ILIKE '%(requested_at DESC)%'
    ) THEN
      CREATE INDEX idx_restore_jobs_created_at ON public.restore_jobs (requested_at DESC);
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'restore_jobs'
        AND indexdef ILIKE '%(status)%'
    ) THEN
      CREATE INDEX idx_restore_jobs_status ON public.restore_jobs (status);
    END IF;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'migration_jobs'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'migration_jobs'
        AND indexdef ILIKE '%(requested_at DESC)%'
    ) THEN
      CREATE INDEX idx_migration_jobs_created_at ON public.migration_jobs (requested_at DESC);
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'migration_jobs'
        AND indexdef ILIKE '%(status)%'
    ) THEN
      CREATE INDEX idx_migration_jobs_status ON public.migration_jobs (status);
    END IF;
  END IF;
END $$;
