export const REQUIRED_BACKUP_FILES = [
  "manifest.json",
  "roles.sql",
  "schema.sql",
  "data.sql",
  "checksums.json",
  "storage.tar.gz",
  "storage-manifest.json",
] as const;

export type RequiredBackupFile = (typeof REQUIRED_BACKUP_FILES)[number];

export type BackupRestoreProfile = "runtime_live_v1" | "scratch_full_v1";
export type RuntimeRecordCountTable = "draw_results" | "draw_result_tiers" | "profiles" | "draw_games";
export type ScratchFullRecordCountTable = RuntimeRecordCountTable | "notifications" | "user_draw_journal";
export type RuntimeRecordCounts = Record<RuntimeRecordCountTable, number>;
export type ScratchFullRecordCounts = Record<ScratchFullRecordCountTable, number>;

export type BackupCatalogRow = {
  id: string;
  backup_key: string;
  label: string;
  backup_type: string;
  storage_path: string;
  manifest_json: BackupManifest;
  app_version: string;
  db_schema_version: string;
  source_kind: string;
  includes_roles: boolean;
  includes_schema: boolean;
  includes_data: boolean;
  includes_storage: boolean;
  deletion_pending: boolean;
  is_default_template: boolean;
  checksum_sha256: string | null;
  size_bytes: number | null;
  created_by: string | null;
  created_at: string;
};

export type BackupManifest = {
  backup_format_version: string;
  backup_key: string;
  label: string;
  app_version: string;
  db_schema_version: string;
  source_kind: string;
  created_at: string;
  includes_roles: boolean;
  includes_schema: boolean;
  includes_data: boolean;
  includes_storage: boolean;
  record_counts: RuntimeRecordCounts | ScratchFullRecordCounts;
  live_restore_safe?: boolean;
  // Archiwa sprzed wprowadzenia profili nie mają tego pola; preflight traktuje je jako runtime_live_v1.
  restore_profile?: BackupRestoreProfile;
  excluded_tables?: string[];
  excluded_table_data?: string[];
  database_dump?: {
    file: "database.dump";
    format: "custom";
    preserves_acl: true;
    restores_owner: false;
  };
  storage_bucket_scope: "all_except_backups";
  required_files: string[];
  checksums: {
    file: "checksums.json";
    algorithm: "sha256";
  };
  migration_history: {
    count: number;
    latest_version?: string;
    index_file: "migration-history/index.json";
  };
  storage: {
    archive_file: "storage.tar.gz";
    manifest_file: "storage-manifest.json";
    buckets: string[];
    object_count: number;
  };
};

export type BackupCompatibility = "compatible" | "incompatible";

export type BackupPreflightResult = {
  compatible: boolean;
  app_version_compatible: boolean;
  schema_version_compatible: boolean;
  required_files_present: boolean;
  checksums_valid: boolean;
  destructive_warning: string;
  backup_app_version: string | null;
  backup_schema_version: string | null;
  current_app_version: string;
  current_schema_version: string | null;
  missing_files: string[];
  checksum_errors: string[];
  warnings: string[];
  errors: string[];
};

export type RestoreJobStatus = "queued" | "running" | "succeeded" | "failed";

export type RestoreJobRow = {
  id: string;
  backup_id: string;
  mode: string;
  status: RestoreJobStatus;
  preflight_result_json: BackupPreflightResult | null;
  result_json: {
    logs?: string[];
    error?: string;
  } | null;
  requested_by: string;
  requested_at: string;
  started_at: string | null;
  finished_at: string | null;
};

export type RestoreJobListItem = RestoreJobRow & {
  backup_label: string | null;
  backup_key: string | null;
};

export type BackupListItem = {
  id: string;
  source_kind: string;
  backup_key: string;
  label: string;
  created_at: string;
  size_bytes: number | null;
  deletion_pending: boolean;
  is_default_template: boolean;
  app_version: string;
  db_schema_version: string;
  compatibility: BackupCompatibility;
};

export type StorageManifest = {
  buckets: Array<{
    bucket: string;
    public?: boolean;
    object_count: number;
    objects: Array<{
      path: string;
      size_bytes: number | null;
      mime_type: string | null;
      last_modified: string | null;
      etag: string | null;
    }>;
  }>;
  total_objects: number;
};

export type UploadMetadata = {
  upload_id: string;
  file_name: string;
  archive_path: string;
  created_at: string;
  uploaded_by: string;
  preflight: BackupPreflightResult;
  backup_id: string | null;
};
