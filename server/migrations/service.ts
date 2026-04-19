import { createConnection } from "node:net";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import { ApiError } from "../backups/errors";

type ConnectionProfileKind = "supabase" | "postgres";

type ConnectionProfileRow = {
  id: string;
  label: string;
  kind: ConnectionProfileKind;
  supabase_url: string | null;
  project_ref: string | null;
  db_host: string | null;
  db_name: string | null;
  is_active: boolean;
  is_system: boolean;
  created_at: string;
  updated_at: string;
};

type MigrationJobRow = {
  id: string;
  source_profile_ref: string | null;
  target_profile_ref: string | null;
  source_kind: string | null;
  target_kind: string | null;
  freeze_writes: boolean;
  includes_storage: boolean;
  status: string;
  preflight_result_json: Record<string, unknown> | null;
  cutover_result_json: Record<string, unknown> | null;
  requested_by: string | null;
  requested_at: string;
  started_at: string | null;
  finished_at: string | null;
};

type TestProfileInput = {
  kind?: string;
  supabase_url?: string;
  project_ref?: string;
  db_host?: string;
  db_name?: string;
  label?: string;
  credentials?: Record<string, unknown>;
};

type StartMigrationInput = {
  source_profile_id?: string;
  target_profile_id?: string;
  freeze_writes?: boolean;
  includes_storage?: boolean;
};

function nowIso(): string {
  return new Date().toISOString();
}

function toEnvToken(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

function extractSchemaVersion(value: unknown): string | null {
  if (typeof value === "string") {
    return value;
  }

  if (value && typeof value === "object" && "version" in value) {
    const nested = (value as { version?: unknown }).version;
    if (typeof nested === "string") {
      return nested;
    }
  }

  return null;
}

function normalizeMajorMinor(version: string | null): string | null {
  if (!version) {
    return null;
  }

  const match = version.match(/(\d+)\.(\d+)/);
  if (!match) {
    return null;
  }

  return `${match[1]}.${match[2]}`;
}

function mapProfileRow(row: Record<string, unknown>): ConnectionProfileRow {
  return {
    id: String(row.id),
    label: String(row.label),
    kind: String(row.kind) as ConnectionProfileKind,
    supabase_url: typeof row.supabase_url === "string" ? row.supabase_url : null,
    project_ref: typeof row.project_ref === "string" ? row.project_ref : null,
    db_host: typeof row.db_host === "string" ? row.db_host : null,
    db_name: typeof row.db_name === "string" ? row.db_name : null,
    is_active: row.is_active === true,
    is_system: row.is_system === true,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function mapMigrationJobRow(row: Record<string, unknown>): MigrationJobRow {
  return {
    id: String(row.id),
    source_profile_ref: typeof row.source_profile_ref === "string" ? row.source_profile_ref : null,
    target_profile_ref: typeof row.target_profile_ref === "string" ? row.target_profile_ref : null,
    source_kind: typeof row.source_kind === "string" ? row.source_kind : null,
    target_kind: typeof row.target_kind === "string" ? row.target_kind : null,
    freeze_writes: row.freeze_writes === true,
    includes_storage: row.includes_storage === true,
    status: String(row.status),
    preflight_result_json: (row.preflight_result_json as Record<string, unknown> | null | undefined) ?? null,
    cutover_result_json: (row.cutover_result_json as Record<string, unknown> | null | undefined) ?? null,
    requested_by: typeof row.requested_by === "string" ? row.requested_by : null,
    requested_at: String(row.requested_at),
    started_at: typeof row.started_at === "string" ? row.started_at : null,
    finished_at: typeof row.finished_at === "string" ? row.finished_at : null,
  };
}

function getCredentials(input: TestProfileInput): Record<string, unknown> {
  if (!input.credentials || typeof input.credentials !== "object") {
    return {};
  }
  return input.credentials as Record<string, unknown>;
}

function getStringCredential(credentials: Record<string, unknown>, key: string): string | null {
  const value = credentials[key];
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  return null;
}

function getNumericCredential(credentials: Record<string, unknown>, key: string): number | null {
  const value = credentials[key];
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

async function testTcpConnection(host: string, port: number, timeoutMs = 4000): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const socket = createConnection({ host, port });

    const timer = setTimeout(() => {
      socket.destroy();
      resolve(false);
    }, timeoutMs);

    socket.once("connect", () => {
      clearTimeout(timer);
      socket.end();
      resolve(true);
    });

    socket.once("error", () => {
      clearTimeout(timer);
      socket.destroy();
      resolve(false);
    });
  });
}

async function readSchemaVersionFromSupabase(input: {
  supabaseUrl: string;
  serviceRoleKey: string;
}): Promise<{ db_ok: boolean; schema_version: string | null; issues: string[] }> {
  const issues: string[] = [];

  try {
    const client = createClient(input.supabaseUrl, input.serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data, error } = await client
      .from("app_settings")
      .select("value")
      .eq("key", "platform.db_schema_version")
      .maybeSingle();

    if (error) {
      issues.push(`db_probe_failed:${error.message}`);
      return { db_ok: false, schema_version: null, issues };
    }

    return {
      db_ok: true,
      schema_version: extractSchemaVersion(data?.value ?? null),
      issues,
    };
  } catch (error) {
    issues.push(`db_probe_failed:${error instanceof Error ? error.message : "unknown"}`);
    return { db_ok: false, schema_version: null, issues };
  }
}

async function probeSupabaseConnection(input: {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
}): Promise<{ success: boolean; api_ok: boolean; db_ok: boolean; schema_version: string | null; issues: string[] }> {
  const issues: string[] = [];
  const healthUrl = `${input.supabaseUrl.replace(/\/+$/g, "")}/auth/v1/health`;

  let apiOk = false;
  try {
    const response = await fetch(healthUrl, {
      method: "GET",
      headers: {
        apikey: input.anonKey,
        Authorization: `Bearer ${input.anonKey}`,
      },
    });

    apiOk = response.ok;
    if (!apiOk) {
      issues.push(`api_probe_failed:${response.status}`);
    }
  } catch (error) {
    issues.push(`api_probe_failed:${error instanceof Error ? error.message : "unknown"}`);
  }

  const dbProbe = await readSchemaVersionFromSupabase({
    supabaseUrl: input.supabaseUrl,
    serviceRoleKey: input.serviceRoleKey,
  });

  issues.push(...dbProbe.issues);

  return {
    success: apiOk && dbProbe.db_ok && issues.length === 0,
    api_ok: apiOk,
    db_ok: dbProbe.db_ok,
    schema_version: dbProbe.schema_version,
    issues,
  };
}

function resolveSupabaseEnv(input: {
  profile: Pick<ConnectionProfileRow, "label" | "project_ref" | "supabase_url">;
  credentials?: Record<string, unknown>;
}) {
  const credentials = input.credentials ?? {};
  const identity = input.profile.project_ref?.trim() || input.profile.label;
  const token = toEnvToken(identity || "DEFAULT");
  const prefix = `MIGRATION_SUPABASE_${token}`;

  const supabaseUrl = getStringCredential(credentials, "supabase_url")
    ?? process.env[`${prefix}_URL`]
    ?? input.profile.supabase_url
    ?? null;

  const anonKey = getStringCredential(credentials, "anon_key")
    ?? process.env[`${prefix}_ANON_KEY`]
    ?? null;

  const serviceRoleKey = getStringCredential(credentials, "service_role_key")
    ?? process.env[`${prefix}_SERVICE_ROLE_KEY`]
    ?? null;

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    throw new ApiError(
      500,
      "migration_supabase_env_missing",
      `Brak danych ENV dla profilu Supabase (${prefix}_URL/_ANON_KEY/_SERVICE_ROLE_KEY).`,
    );
  }

  return {
    supabase_url: supabaseUrl,
    anon_key: anonKey,
    service_role_key: serviceRoleKey,
    env_prefix: prefix,
  };
}

function resolvePostgresDsn(input: {
  profile: Pick<ConnectionProfileRow, "label">;
  credentials?: Record<string, unknown>;
}) {
  const credentials = input.credentials ?? {};
  const explicitDsn = getStringCredential(credentials, "dsn");
  if (explicitDsn) {
    return { dsn: explicitDsn, env_key: null };
  }

  const token = toEnvToken(input.profile.label || "DEFAULT");
  const envKey = `MIGRATION_POSTGRES_${token}_DSN`;
  const dsn = process.env[envKey];
  if (!dsn) {
    throw new ApiError(500, "migration_postgres_env_missing", `Brak DSN w ENV (${envKey}).`);
  }

  return { dsn, env_key: envKey };
}

async function writeAuditLog(input: {
  serviceClient: SupabaseClient;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
}): Promise<void> {
  const { error } = await input.serviceClient.from("audit_logs").insert({
    user_id: input.actorUserId,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId,
    details: input.details,
  });

  if (error) {
    throw new ApiError(500, "audit_insert_failed", `Nie udalo sie zapisac audit logu: ${error.message}`);
  }
}

export class MigrationsService {
  async listProfiles(input: { serviceClient: SupabaseClient }): Promise<{ profiles: ConnectionProfileRow[] }> {
    const { data, error } = await input.serviceClient
      .from("connection_profiles_meta")
      .select("id, label, kind, supabase_url, project_ref, db_host, db_name, is_active, is_system, created_at, updated_at")
      .order("created_at", { ascending: false });

    if (error) {
      throw new ApiError(500, "profiles_read_failed", `Nie udalo sie odczytac profili polaczen: ${error.message}`);
    }

    const profiles = (data ?? []).map((row) => mapProfileRow(row as Record<string, unknown>));
    return { profiles };
  }

  async testConnection(input: {
    payload: TestProfileInput;
  }): Promise<{ success: boolean; api_ok?: boolean; db_ok?: boolean; schema_version?: string | null; issues: string[] }> {
    const kind = input.payload.kind;
    if (kind !== "supabase" && kind !== "postgres") {
      throw new ApiError(400, "validation_error", "Pole kind musi miec wartosc: supabase albo postgres.");
    }

    if (kind === "supabase") {
      const resolved = resolveSupabaseEnv({
        profile: {
          label: input.payload.label ?? input.payload.project_ref ?? "profile",
          project_ref: input.payload.project_ref ?? null,
          supabase_url: input.payload.supabase_url ?? null,
        },
        credentials: getCredentials(input.payload),
      });

      const probe = await probeSupabaseConnection({
        supabaseUrl: resolved.supabase_url,
        anonKey: resolved.anon_key,
        serviceRoleKey: resolved.service_role_key,
      });

      return {
        success: probe.success,
        api_ok: probe.api_ok,
        db_ok: probe.db_ok,
        schema_version: probe.schema_version,
        issues: probe.issues,
      };
    }

    const credentials = getCredentials(input.payload);
    let host = (input.payload.db_host ?? "").trim() || getStringCredential(credentials, "host") || null;
    let port = getNumericCredential(credentials, "port") ?? 5432;

    if (!host) {
      const { dsn } = resolvePostgresDsn({
        profile: {
          label: input.payload.label ?? "profile",
        },
        credentials,
      });

      let url: URL;
      try {
        url = new URL(dsn);
      } catch {
        throw new ApiError(400, "validation_error", "Nieprawidlowy DSN PostgreSQL.");
      }

      host = url.hostname;
      port = Number(url.port || "5432");
    }

    if (!host) {
      throw new ApiError(400, "validation_error", "Brak hosta PostgreSQL do testu polaczenia.");
    }

    const dbOk = await testTcpConnection(host, port);

    return {
      success: dbOk,
      db_ok: dbOk,
      schema_version: null,
      issues: dbOk ? [] : ["db_probe_failed"],
    };
  }

  private async getProfileById(serviceClient: SupabaseClient, profileId: string): Promise<ConnectionProfileRow> {
    const { data, error } = await serviceClient
      .from("connection_profiles_meta")
      .select("id, label, kind, supabase_url, project_ref, db_host, db_name, is_active, is_system, created_at, updated_at")
      .eq("id", profileId)
      .maybeSingle();

    if (error) {
      throw new ApiError(500, "profile_read_failed", `Nie udalo sie odczytac profilu: ${error.message}`);
    }

    if (!data) {
      throw new ApiError(404, "profile_not_found", `Nie znaleziono profilu polaczenia (${profileId}).`);
    }

    return mapProfileRow(data as Record<string, unknown>);
  }

  private async probeProfileSchemaVersion(profile: ConnectionProfileRow): Promise<{ success: boolean; schemaVersion: string | null; issues: string[] }> {
    if (profile.kind === "supabase") {
      const resolved = resolveSupabaseEnv({ profile });
      const probe = await probeSupabaseConnection({
        supabaseUrl: resolved.supabase_url,
        anonKey: resolved.anon_key,
        serviceRoleKey: resolved.service_role_key,
      });

      return {
        success: probe.success,
        schemaVersion: probe.schema_version,
        issues: probe.issues,
      };
    }

    const { dsn } = resolvePostgresDsn({ profile });

    let url: URL;
    try {
      url = new URL(dsn);
    } catch {
      return { success: false, schemaVersion: null, issues: ["invalid_postgres_dsn"] };
    }

    const dbOk = await testTcpConnection(url.hostname, Number(url.port || "5432"));
    return {
      success: dbOk,
      schemaVersion: null,
      issues: dbOk ? [] : ["db_probe_failed"],
    };
  }

  async startMigration(input: {
    payload: StartMigrationInput;
    serviceClient: SupabaseClient;
    actorUserId: string;
    actorProfileId: string;
  }): Promise<{ job: MigrationJobRow | null; preflight: Record<string, unknown>; issues: string[] }> {
    const sourceProfileId = input.payload.source_profile_id?.trim();
    const targetProfileId = input.payload.target_profile_id?.trim();

    if (!sourceProfileId || !targetProfileId) {
      throw new ApiError(400, "validation_error", "source_profile_id i target_profile_id sa wymagane.");
    }

    const source = await this.getProfileById(input.serviceClient, sourceProfileId);
    const target = await this.getProfileById(input.serviceClient, targetProfileId);

    const sourceProbe = await this.probeProfileSchemaVersion(source);
    const targetProbe = await this.probeProfileSchemaVersion(target);

    const issues = Array.from(new Set([...sourceProbe.issues.map((issue) => `source:${issue}`), ...targetProbe.issues.map((issue) => `target:${issue}`)]));

    const sourceMajorMinor = normalizeMajorMinor(sourceProbe.schemaVersion);
    const targetMajorMinor = normalizeMajorMinor(targetProbe.schemaVersion);
    const schemaVersionOk = Boolean(sourceMajorMinor && targetMajorMinor && sourceMajorMinor === targetMajorMinor);

    if (!schemaVersionOk) {
      issues.push("schema_version_mismatch");
    }

    const preflight = {
      compatible: sourceProbe.success && targetProbe.success && schemaVersionOk && issues.length === 0,
      checks: {
        source_ok: sourceProbe.success,
        target_ok: targetProbe.success,
        schema_version_ok: schemaVersionOk,
        source_schema_version: sourceProbe.schemaVersion,
        target_schema_version: targetProbe.schemaVersion,
        issues,
      },
      checked_at: nowIso(),
    };

    if (!preflight.compatible) {
      return {
        job: null,
        preflight,
        issues,
      };
    }

    const { data, error } = await input.serviceClient
      .from("migration_jobs")
      .insert({
        source_profile_ref: source.id,
        target_profile_ref: target.id,
        source_kind: source.kind,
        target_kind: target.kind,
        freeze_writes: input.payload.freeze_writes === true,
        includes_storage: input.payload.includes_storage === true,
        status: "queued",
        preflight_result_json: preflight,
        requested_by: input.actorProfileId,
      })
      .select("*")
      .single();

    if (error) {
      throw new ApiError(500, "migration_job_insert_failed", `Nie udalo sie utworzyc migration_job: ${error.message}`);
    }

    const job = mapMigrationJobRow(data as Record<string, unknown>);

    await writeAuditLog({
      serviceClient: input.serviceClient,
      actorUserId: input.actorUserId,
      action: "migration.started",
      entityType: "migration_job",
      entityId: job.id,
      details: {
        source_profile_id: source.id,
        target_profile_id: target.id,
        freeze_writes: input.payload.freeze_writes === true,
        includes_storage: input.payload.includes_storage === true,
      },
    });

    return { job, preflight, issues: [] };
  }

  async listJobs(input: {
    serviceClient: SupabaseClient;
    page: number;
    limit: number;
  }): Promise<{ jobs: MigrationJobRow[]; page: number; limit: number; total: number }> {
    const offset = (input.page - 1) * input.limit;

    const { data, error, count } = await input.serviceClient
      .from("migration_jobs")
      .select("*", { count: "exact" })
      .order("requested_at", { ascending: false })
      .range(offset, offset + input.limit - 1);

    if (error) {
      throw new ApiError(500, "migration_jobs_read_failed", `Nie udalo sie odczytac migration_jobs: ${error.message}`);
    }

    const jobs = (data ?? []).map((row) => mapMigrationJobRow(row as Record<string, unknown>));

    return {
      jobs,
      page: input.page,
      limit: input.limit,
      total: count ?? jobs.length,
    };
  }

  async getJob(input: {
    serviceClient: SupabaseClient;
    jobId: string;
  }): Promise<{ job: MigrationJobRow }> {
    const { data, error } = await input.serviceClient
      .from("migration_jobs")
      .select("*")
      .eq("id", input.jobId)
      .maybeSingle();

    if (error) {
      throw new ApiError(500, "migration_job_read_failed", `Nie udalo sie odczytac migration_job: ${error.message}`);
    }

    if (!data) {
      throw new ApiError(404, "migration_job_not_found", "Nie znaleziono migration_job.");
    }

    return {
      job: mapMigrationJobRow(data as Record<string, unknown>),
    };
  }

  async cutoverJob(input: {
    serviceClient: SupabaseClient;
    actorUserId: string;
    jobId: string;
  }): Promise<{ job: MigrationJobRow }> {
    const { job } = await this.getJob({
      serviceClient: input.serviceClient,
      jobId: input.jobId,
    });

    if (job.status !== "ready_for_cutover") {
      throw new ApiError(409, "invalid_state_transition", "Cutover wymaga statusu ready_for_cutover.");
    }

    if (!job.target_profile_ref) {
      throw new ApiError(409, "migration_target_missing", "Brak target_profile_ref dla migration_job.");
    }

    const targetProfile = await this.getProfileById(input.serviceClient, job.target_profile_ref);
    if (targetProfile.kind !== "supabase") {
      throw new ApiError(400, "unsupported_target_kind", "Cutover runtime switch obsluguje tylko target kind = supabase.");
    }

    const resolved = resolveSupabaseEnv({ profile: targetProfile });
    const probe = await probeSupabaseConnection({
      supabaseUrl: resolved.supabase_url,
      anonKey: resolved.anon_key,
      serviceRoleKey: resolved.service_role_key,
    });

    if (!probe.success) {
      throw new ApiError(409, "preflight_failed", `Cutover preflight failed: ${probe.issues.join(" | ")}`);
    }

    const runtimeStore = new RuntimeConfigStore();
    await runtimeStore.save({
      initialized_at: nowIso(),
      initialization_mode: "attach_existing",
      supabase_url: resolved.supabase_url,
      anon_key: resolved.anon_key,
      service_role_key: resolved.service_role_key,
      schema_version: probe.schema_version,
    });

    const setupPayload = {
      db_type: "supabase",
      supabase_url: resolved.supabase_url,
      is_initialized: true,
      initialized_at: nowIso(),
    };

    const { data: setupConfig, error: setupReadError } = await input.serviceClient
      .from("app_setup_config")
      .select("id")
      .limit(1)
      .maybeSingle();

    if (setupReadError) {
      throw new ApiError(500, "app_setup_config_read_failed", `Nie udalo sie odczytac app_setup_config: ${setupReadError.message}`);
    }

    if (setupConfig?.id) {
      const { error: setupUpdateError } = await input.serviceClient
        .from("app_setup_config")
        .update(setupPayload)
        .eq("id", setupConfig.id);

      if (setupUpdateError) {
        throw new ApiError(500, "app_setup_config_update_failed", `Nie udalo sie zaktualizowac app_setup_config: ${setupUpdateError.message}`);
      }
    } else {
      const { error: setupInsertError } = await input.serviceClient
        .from("app_setup_config")
        .insert(setupPayload);

      if (setupInsertError) {
        throw new ApiError(500, "app_setup_config_insert_failed", `Nie udalo sie utworzyc app_setup_config: ${setupInsertError.message}`);
      }
    }

    const cutoverResult = {
      switched_at: nowIso(),
      target_profile_id: targetProfile.id,
      target_kind: targetProfile.kind,
      runtime_supabase_url: resolved.supabase_url,
      schema_version: probe.schema_version,
    };

    const { data: updatedJobRow, error: updateError } = await input.serviceClient
      .from("migration_jobs")
      .update({
        status: "succeeded",
        started_at: job.started_at ?? nowIso(),
        finished_at: nowIso(),
        cutover_result_json: cutoverResult,
      })
      .eq("id", job.id)
      .select("*")
      .single();

    if (updateError) {
      throw new ApiError(500, "migration_job_update_failed", `Nie udalo sie zaktualizowac migration_job: ${updateError.message}`);
    }

    await writeAuditLog({
      serviceClient: input.serviceClient,
      actorUserId: input.actorUserId,
      action: "migration.cutover",
      entityType: "migration_job",
      entityId: job.id,
      details: {
        target_profile_id: targetProfile.id,
        runtime_supabase_url: resolved.supabase_url,
      },
    });

    return {
      job: mapMigrationJobRow(updatedJobRow as Record<string, unknown>),
    };
  }
}
