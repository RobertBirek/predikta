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

type BootstrapRequestOptions = {
  setupToken?: string;
};

function bootstrapHeaders(options: BootstrapRequestOptions = {}): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options.setupToken?.trim()) {
    headers["x-admincore-setup-token"] = options.setupToken.trim();
  }
  return headers;
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as T;
  return payload;
}

function normalizeErrorMessage(fallback: string, issues?: BootstrapIssue[]): string {
  if (issues && issues.length > 0) {
    return issues[0].message;
  }
  return fallback;
}

export async function fetchBootstrapStatus(): Promise<BootstrapStatusResponse> {
  const response = await fetch("/api/bootstrap/status", {
    method: "GET",
  });

  if (!response.ok) {
    throw new Error("Nie udało się pobrać statusu bootstrap.");
  }

  return readJson<BootstrapStatusResponse>(response);
}

export async function testBootstrapConnection(
  connection: BootstrapConnectionInput,
  options: BootstrapRequestOptions = {},
): Promise<BootstrapTestConnectionResponse> {
  const response = await fetch("/api/bootstrap/test-connection", {
    method: "POST",
    headers: bootstrapHeaders(options),
    body: JSON.stringify(connection),
  });

  const payload = await readJson<BootstrapTestConnectionResponse>(response);
  if (!response.ok) {
    throw new Error(normalizeErrorMessage("Test połączenia nieudany.", payload.issues));
  }

  return payload;
}

export async function initializeBootstrap(
  payload: BootstrapInitializeRequest,
  options: BootstrapRequestOptions = {},
): Promise<BootstrapInitializeResponse> {
  const response = await fetch("/api/bootstrap/initialize", {
    method: "POST",
    headers: bootstrapHeaders(options),
    body: JSON.stringify(payload),
  });

  const parsed = await readJson<BootstrapInitializeResponse>(response);
  if (!response.ok) {
    throw new Error(normalizeErrorMessage(parsed.message || "Inicjalizacja nieudana.", parsed.issues));
  }

  return parsed;
}
