export type BootstrapStatus = "ready" | "needs_setup" | "invalid_config" | "incompatible_version";

export type BootstrapIssueCode =
  | "missing_runtime_config"
  | "missing_encryption_key"
  | "invalid_supabase_url"
  | "invalid_anon_key"
  | "invalid_service_role_key"
  | "invalid_credentials"
  | "api_unreachable"
  | "db_unreachable"
  | "schema_version_missing"
  | "schema_version_incompatible"
  | "validation_error"
  | "initialize_failed";

export type BootstrapIssue = {
  code: BootstrapIssueCode;
  message: string;
};

export type BootstrapConnectionInput = {
  supabase_url: string;
  anon_key: string;
  service_role_key: string;
};

export type BootstrapConnectionProbe = {
  api_ok: boolean;
  db_ok: boolean;
  schema_version: string | null;
  min_schema_version: string | null;
  schema_compatible: boolean;
  issues: BootstrapIssue[];
};

export type BootstrapRuntimeConfig = {
  initialized_at: string;
  initialization_mode: InitializeMode;
  supabase_url: string;
  anon_key: string;
  service_role_key: string;
  schema_version: string | null;
};

export type InitializeMode = "seed_default" | "restore_backup" | "attach_existing";

export type BootstrapStatusResponse = {
  status: BootstrapStatus;
  checks: {
    config_present: boolean;
    api_ok: boolean;
    db_ok: boolean;
    schema_version: string | null;
    min_schema_version: string | null;
    schema_compatible: boolean;
    issues: BootstrapIssue[];
  };
  active_connection: {
    supabase_url: string | null;
    anon_key: string | null;
    service_role_key_masked: string | null;
    initialized_at: string | null;
    initialization_mode: InitializeMode | null;
  };
};

export type BootstrapTestConnectionResponse = {
  success: boolean;
  api_ok: boolean;
  db_ok: boolean;
  schema_version: string | null;
  min_schema_version: string | null;
  schema_compatible: boolean;
  issues: BootstrapIssue[];
};

export type BootstrapInitializeRequest = {
  mode: InitializeMode;
  connection: BootstrapConnectionInput;
  company_name?: string;
  admin_user_id?: string;
  backup_data?: Record<string, unknown>;
};

export type BootstrapInitializeResponse = {
  success: boolean;
  status: BootstrapStatus;
  message: string;
  issues: BootstrapIssue[];
};

export type RuntimeConfigStoreLike = {
  load: () => Promise<BootstrapRuntimeConfig | null>;
  save: (config: BootstrapRuntimeConfig) => Promise<void>;
};
