import { supabase } from "@/integrations/supabase/client";

export type BackupCompatibility = "compatible" | "incompatible";

export type BackupListItem = {
  id: string;
  backup_key: string;
  label: string;
  created_at: string;
  size_bytes: number | null;
  is_default_template: boolean;
  app_version: string;
  db_schema_version: string;
  compatibility: BackupCompatibility;
};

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

export type BackupCatalogItem = {
  id: string;
  backup_key: string;
  label: string;
  app_version: string;
  db_schema_version: string;
  created_at: string;
  size_bytes: number | null;
  is_default_template: boolean;
  manifest_json?: {
    storage?: { object_count?: number };
  };
};

export type RestoreJob = {
  id: string;
  backup_id: string;
  status: "queued" | "running" | "succeeded" | "failed";
  preflight_result_json: BackupPreflightResult | null;
  result_json: {
    logs?: string[];
    error?: string;
  } | null;
  requested_at: string;
  started_at: string | null;
  finished_at: string | null;
};

export type RestoreJobListItem = RestoreJob & {
  backup_label: string | null;
  backup_key: string | null;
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

async function getAccessToken(explicitToken?: string): Promise<string> {
  if (explicitToken && explicitToken.trim()) {
    return explicitToken.trim();
  }

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  if (!token) {
    throw new Error("Brak aktywnej sesji użytkownika dla operacji backup/restore.");
  }

  return token;
}

async function requestJson<T>(path: string, options: RequestInit = {}, accessToken?: string): Promise<T> {
  const token = await getAccessToken(accessToken);
  const response = await fetch(path, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers ?? {}),
    },
  });

  const text = await response.text();
  const payload = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  if (!response.ok) {
    const message = typeof payload.error === "string" ? payload.error : `Błąd API (${response.status})`;
    throw new Error(message);
  }

  return payload as T;
}

export async function createBackup(options?: { label?: string; accessToken?: string }): Promise<{ backup: BackupCatalogItem }> {
  return requestJson<{ backup: BackupCatalogItem }>(
    "/api/backups/create",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: options?.label }),
    },
    options?.accessToken,
  );
}

export async function listBackups(options?: { accessToken?: string }): Promise<{ backups: BackupListItem[] }> {
  return requestJson<{ backups: BackupListItem[] }>("/api/backups", { method: "GET" }, options?.accessToken);
}

export async function getBackupDetails(backupId: string, options?: { accessToken?: string }): Promise<{ backup: BackupCatalogItem; preflight: BackupPreflightResult }> {
  return requestJson<{ backup: BackupCatalogItem; preflight: BackupPreflightResult }>(
    `/api/backups/${backupId}`,
    { method: "GET" },
    options?.accessToken,
  );
}

export async function deleteBackup(backupId: string, options?: { accessToken?: string }): Promise<void> {
  await requestJson<{ success: boolean }>(`/api/backups/${backupId}`, { method: "DELETE" }, options?.accessToken);
}

export async function setDefaultBackup(backupId: string, options?: { accessToken?: string }): Promise<{ backup: BackupCatalogItem }> {
  return requestJson<{ backup: BackupCatalogItem }>(
    `/api/backups/${backupId}/set-default`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) },
    options?.accessToken,
  );
}

export async function startRestore(backupId: string, options?: { accessToken?: string }): Promise<{ job: RestoreJob; preflight: BackupPreflightResult }> {
  return requestJson<{ job: RestoreJob; preflight: BackupPreflightResult }>(
    `/api/backups/${backupId}/restore`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm_destructive: true }),
    },
    options?.accessToken,
  );
}

export async function getRestoreJob(jobId: string, options?: { accessToken?: string }): Promise<{ job: RestoreJob }> {
  return requestJson<{ job: RestoreJob }>(`/api/backups/jobs/${jobId}`, { method: "GET" }, options?.accessToken);
}

export async function listRestoreJobs(options?: { limit?: number; accessToken?: string }): Promise<{ jobs: RestoreJobListItem[] }> {
  const limit = options?.limit ?? 10;
  return requestJson<{ jobs: RestoreJobListItem[] }>(`/api/backups/jobs?limit=${encodeURIComponent(String(limit))}`, { method: "GET" }, options?.accessToken);
}

export async function uploadBackupArchive(file: File, options?: { accessToken?: string }): Promise<{ upload: UploadMetadata }> {
  const token = await getAccessToken(options?.accessToken);
  const response = await fetch("/api/backups/uploads", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/octet-stream",
      "x-backup-file-name": file.name,
    },
    body: await file.arrayBuffer(),
  });

  const text = await response.text();
  const payload = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  if (!response.ok) {
    const message = typeof payload.error === "string" ? payload.error : `Błąd API (${response.status})`;
    throw new Error(message);
  }

  return payload as { upload: UploadMetadata };
}

export async function startRestoreFromUpload(uploadId: string, options?: { accessToken?: string }): Promise<{ job: RestoreJob; preflight: BackupPreflightResult }> {
  return requestJson<{ job: RestoreJob; preflight: BackupPreflightResult }>(
    `/api/backups/uploads/${uploadId}/restore`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm_destructive: true }),
    },
    options?.accessToken,
  );
}

export async function downloadBackupArchive(backupId: string, options?: { accessToken?: string }): Promise<{ blob: Blob; fileName: string }> {
  const token = await getAccessToken(options?.accessToken);
  const response = await fetch(`/api/backups/${backupId}/download`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    const payload = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    const message = typeof payload.error === "string" ? payload.error : `Błąd API (${response.status})`;
    throw new Error(message);
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/);

  return {
    blob,
    fileName: match?.[1] ?? `backup-${backupId}.tar.gz`,
  };
}
