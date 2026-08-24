export const BACKUP_FORMAT_VERSION = "1.0.0";
export const DEFAULT_BACKUPS_ROOT = ".runtime/backups";
export const BACKUP_ARTIFACTS_DIR = "artifacts";
export const BACKUP_UPLOADS_DIR = "uploads";
export const DEFAULT_BACKUP_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;
export const REQUIRED_SQL_FILES = ["roles.sql", "schema.sql", "data.sql"] as const;
export const STORAGE_ARCHIVE_FILE = "storage.tar.gz";
export const STORAGE_MANIFEST_FILE = "storage-manifest.json";
export const CHECKSUMS_FILE = "checksums.json";
export const SIGNATURE_FILE = "signature.json";
export const MANIFEST_FILE = "manifest.json";
export const MIGRATION_HISTORY_DIR = "migration-history";
export const MIGRATION_INDEX_FILE = "migration-history/index.json";
export const LIVE_RESTORE_PROFILE = "runtime_live_v1";
export const SCRATCH_FULL_RESTORE_PROFILE = "scratch_full_v1";
export const DATABASE_DUMP_FILE = "database.dump";
export const BACKUP_RECORD_COUNT_TABLES = ["draw_results", "draw_result_tiers", "profiles", "draw_games"] as const;
export const SCRATCH_FULL_RECORD_COUNT_TABLES = [
  "draw_results",
  "draw_result_tiers",
  "profiles",
  "draw_games",
  "notifications",
  "user_draw_journal",
] as const;
export const LIVE_RESTORE_EXCLUDED_TABLES = [
  "public.app_releases",
  "public.audit_logs",
  "public.backup_catalog",
  "public.connection_profiles_meta",
  "public.migration_jobs",
  "public.restore_jobs",
] as const;
