import { supabase } from "@/integrations/supabase/client";

export class MigrationsApiError extends Error {
  code?: string;
  issues?: string[];
  payload?: Record<string, unknown>;

  constructor(message: string, options?: { code?: string; issues?: string[]; payload?: Record<string, unknown> }) {
    super(message);
    this.code = options?.code;
    this.issues = options?.issues;
    this.payload = options?.payload;
  }
}

export type MigrationJob = {
  id: string;
  status: string;
  cutover_result_json: Record<string, unknown> | null;
  preflight_result_json: Record<string, unknown> | null;
};

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new MigrationsApiError("Brak aktywnej sesji użytkownika.");
  }
  return token;
}

async function requestJson<T>(path: string, options: RequestInit): Promise<T> {
  const token = await getAccessToken();
  const response = await fetch(path, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers ?? {}),
    },
  });

  const raw = await response.text();
  const payload = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};

  if (!response.ok) {
    throw new MigrationsApiError(
      typeof payload.error === "string" ? payload.error : `Błąd API (${response.status})`,
      {
        code: typeof payload.code === "string" ? payload.code : undefined,
        issues: Array.isArray(payload.issues) ? payload.issues.filter((item): item is string => typeof item === "string") : undefined,
        payload,
      },
    );
  }

  return payload as T;
}

export async function testMigrationProfile(payload: {
  kind: "supabase" | "postgres";
  supabase_url?: string;
  project_ref?: string;
  label?: string;
  credentials?: Record<string, unknown>;
}) {
  return requestJson<{
    success: boolean;
    profile_id?: string | null;
    tables?: string[];
    issues: string[];
  }>("/api/migrations/profiles/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function startMigrationJob(payload: {
  source_profile_id: string;
  target_profile_id: string;
  freeze_writes: boolean;
  includes_storage: boolean;
}) {
  return requestJson<{
    job: MigrationJob;
    preflight: Record<string, unknown>;
    issues: string[];
  }>("/api/migrations/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function runMigrationJob(jobId: string) {
  return requestJson<{ queued: boolean; job_id: string }>(`/api/migrations/jobs/${jobId}/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
}

export async function getMigrationJob(jobId: string) {
  return requestJson<{ job: MigrationJob }>(`/api/migrations/jobs/${jobId}`, {
    method: "GET",
  });
}

export async function cutoverMigrationJob(jobId: string) {
  return requestJson<{
    success: boolean;
    rolled_back: boolean;
    guidance?: string[];
    post_check?: Record<string, unknown>;
    job: MigrationJob;
  }>(`/api/migrations/jobs/${jobId}/cutover`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
}
