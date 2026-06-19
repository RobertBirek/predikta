import { createConnection } from "node:net";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import type { RuntimeConfigStoreLike } from "../bootstrap/types";
import { ApiError } from "../backups/errors";
import { evaluateSupabaseUrlSafety } from "../bootstrap/url-safety";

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

type StorageSyncInput = {
  sourceSupabase: {
    supabase_url: string;
    service_role_key: string;
  };
  targetSupabase: {
    supabase_url: string;
    service_role_key: string;
  };
  buckets: string[];
};

type StorageSyncResult = {
  success: boolean;
  synced: number;
  failed: number;
  buckets_synced: string[];
  issues: string[];
};

type DbManagementCallInput = {
  supabase_url: string;
  service_role_key: string;
  action: string;
  payload?: Record<string, unknown>;
};

type SupabaseEndpoint = {
  profile_ref: string;
  kind: "supabase";
  supabase_url: string;
  anon_key: string;
  service_role_key: string;
};

type MigrationsServiceOptions = {
  runtimeStore?: RuntimeConfigStoreLike;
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

function normalizeSupabaseUrl(value: string): string {
  return value.trim().replace(/\/+$/g, "");
}

function ensureRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object") {
    return value as Record<string, unknown>;
  }
  return {};
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function encodeObjectPath(path: string): string {
  return path
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

async function testTcpConnection(host: string, port: number, timeoutMs = 4000): Promise<boolean> {
  return new Promise<boolean>((resolvePromise) => {
    const socket = createConnection({ host, port });

    const timer = setTimeout(() => {
      socket.destroy();
      resolvePromise(false);
    }, timeoutMs);

    socket.once("connect", () => {
      clearTimeout(timer);
      socket.end();
      resolvePromise(true);
    });

    socket.once("error", () => {
      clearTimeout(timer);
      socket.destroy();
      resolvePromise(false);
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

  if (!supabaseUrl || !serviceRoleKey) {
    throw new ApiError(
      500,
      "migration_supabase_env_missing",
      `Brak danych ENV dla profilu Supabase (${prefix}_URL/_SERVICE_ROLE_KEY).`,
    );
  }

  if (process.env.MIGRATION_ALLOW_LOCAL_URLS !== "true") {
    const safety = evaluateSupabaseUrlSafety(supabaseUrl);
    if (!safety.allowed) {
      throw new ApiError(
        500,
        "migration_supabase_url_unsafe",
        `Niedozwolony URL Supabase (${safety.reason}).`,
      );
    }
  }

  const normalizedUrl = normalizeSupabaseUrl(supabaseUrl);

  // Health probe moze korzystac z anon key, ale w trybie migracji dopuszczamy fallback
  // do service role key, gdy anon key nie zostal przekazany.
  const effectiveAnonKey = anonKey ?? serviceRoleKey;

  return {
    supabase_url: normalizedUrl,
    anon_key: effectiveAnonKey,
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
  private readonly runtimeStore: RuntimeConfigStoreLike;

  constructor(options?: MigrationsServiceOptions) {
    this.runtimeStore = options?.runtimeStore ?? new RuntimeConfigStore();
  }

  private extractIssuesFromJobJson(value: unknown): string[] {
    const json = ensureRecord(value);
    return asStringArray(json.issues);
  }

  private getTempExportPath(jobId: string): string {
    return resolve(process.cwd(), ".runtime", "migrations", "tmp", `${jobId}-export.json`);
  }

  private async persistTempExportPayload(jobId: string, payload: Record<string, unknown>): Promise<string> {
    const filePath = this.getTempExportPath(jobId);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");
    return filePath;
  }

  private async removeTempExportPayload(filePath: string | null): Promise<void> {
    if (!filePath) return;
    await rm(filePath, { force: true });
  }

  private async updateJobRow(input: {
    serviceClient: SupabaseClient;
    jobId: string;
    patch: Record<string, unknown>;
  }): Promise<MigrationJobRow> {
    const { data, error } = await input.serviceClient
      .from("migration_jobs")
      .update(input.patch)
      .eq("id", input.jobId)
      .select("*")
      .single();

    if (error) {
      throw new ApiError(500, "migration_job_update_failed", `Nie udalo sie zaktualizowac migration_job: ${error.message}`);
    }

    return mapMigrationJobRow(data as Record<string, unknown>);
  }

  protected async fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  protected async callDbManagementFunction(input: DbManagementCallInput): Promise<Record<string, unknown>> {
    const endpoint = `${normalizeSupabaseUrl(input.supabase_url)}/functions/v1/db-management`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: input.service_role_key,
        Authorization: `Bearer ${input.service_role_key}`,
      },
      body: JSON.stringify({
        action: input.action,
        ...(input.payload ?? {}),
      }),
    });

    const raw = await response.text();
    let payload: Record<string, unknown> = {};
    if (raw.trim()) {
      try {
        payload = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        payload = { error: raw };
      }
    }

    if (!response.ok || payload.success === false) {
      const errorMessage = typeof payload.error === "string"
        ? payload.error
        : `Wywolanie db-management (${input.action}) nieudane`;
      const errorCode = typeof payload.code === "string" ? payload.code : "db_management_call_failed";
      throw new ApiError(response.status || 500, errorCode, errorMessage);
    }

    return payload;
  }

  protected async probeSupabase(input: {
    supabaseUrl: string;
    anonKey: string;
    serviceRoleKey: string;
  }): Promise<{ success: boolean; api_ok: boolean; db_ok: boolean; schema_version: string | null; issues: string[] }> {
    return probeSupabaseConnection({
      supabaseUrl: input.supabaseUrl,
      anonKey: input.anonKey,
      serviceRoleKey: input.serviceRoleKey,
    });
  }

  private async downloadExportBackupFile(input: {
    supabase_url: string;
    service_role_key: string;
    fileName: string;
  }): Promise<Record<string, unknown>> {
    const client = createClient(input.supabase_url, input.service_role_key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data, error } = await client.storage.from("backups").download(input.fileName);
    if (error || !data) {
      throw new ApiError(500, "export_backup_download_failed", `Nie udalo sie pobrac backupu eksportu: ${error?.message ?? "unknown"}`);
    }

    const text = await data.text();
    if (!text.trim()) {
      throw new ApiError(500, "export_backup_empty", "Pobrany backup eksportu jest pusty.");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ApiError(500, "export_backup_invalid_json", "Pobrany backup eksportu nie jest poprawnym JSON.");
    }

    return ensureRecord(parsed);
  }

  private async resolveExportPayload(input: {
    source: SupabaseEndpoint;
    exportResponse: Record<string, unknown>;
  }): Promise<Record<string, unknown>> {
    const inlinePayload = ensureRecord(input.exportResponse.backup_data);
    if (Object.keys(inlinePayload).length > 0) {
      return inlinePayload;
    }

    const fileName = typeof input.exportResponse.fileName === "string"
      ? input.exportResponse.fileName
      : typeof input.exportResponse.file_name === "string"
        ? input.exportResponse.file_name
        : null;

    if (fileName) {
      return this.downloadExportBackupFile({
        supabase_url: input.source.supabase_url,
        service_role_key: input.source.service_role_key,
        fileName,
      });
    }

    throw new ApiError(500, "export_payload_missing", "Brak danych eksportu (backup_data/fileName).");
  }

  private async resolveCurrentRuntimeSource(): Promise<SupabaseEndpoint> {
    const runtimeConfig = await this.runtimeStore.load();
    if (!runtimeConfig) {
      throw new ApiError(503, "missing_runtime_config", "Brak aktywnej konfiguracji runtime dla source_profile_id='current'.");
    }

    return {
      profile_ref: "current",
      kind: "supabase",
      supabase_url: normalizeSupabaseUrl(runtimeConfig.supabase_url),
      anon_key: runtimeConfig.anon_key,
      service_role_key: runtimeConfig.service_role_key,
    };
  }

  private async resolvePipelineSupabaseEndpoint(input: {
    serviceClient: SupabaseClient;
    profileRef: string | null;
    role: "source" | "target";
  }): Promise<SupabaseEndpoint> {
    const ref = input.profileRef?.trim() || (input.role === "source" ? "current" : "");

    if (!ref) {
      throw new ApiError(400, "migration_profile_missing", `Brak ${input.role}_profile_ref.`);
    }

    if (ref === "current") {
      return this.resolveCurrentRuntimeSource();
    }

    const profile = await this.getProfileById(input.serviceClient, ref);
    if (profile.kind !== "supabase") {
      throw new ApiError(400, "unsupported_profile_kind", `Pipeline obsługuje tylko profile Supabase (otrzymano: ${profile.kind}).`);
    }

    const resolved = resolveSupabaseEnv({ profile });

    return {
      profile_ref: profile.id,
      kind: "supabase",
      supabase_url: resolved.supabase_url,
      anon_key: resolved.anon_key,
      service_role_key: resolved.service_role_key,
    };
  }

  private async ensureConnectionProfileForSupabase(input: {
    serviceClient: SupabaseClient;
    payload: TestProfileInput;
    resolved: { supabase_url: string };
  }): Promise<string | null> {
    const normalizedUrl = normalizeSupabaseUrl(input.resolved.supabase_url);

    const { data: existing, error: readError } = await input.serviceClient
      .from("connection_profiles_meta")
      .select("id")
      .eq("kind", "supabase")
      .eq("supabase_url", normalizedUrl)
      .limit(1)
      .maybeSingle();

    if (readError) {
      throw new ApiError(500, "connection_profile_read_failed", `Nie udalo sie odczytac profilu polaczenia: ${readError.message}`);
    }

    if (existing?.id) {
      return String(existing.id);
    }

    const fallbackLabel = input.payload.project_ref?.trim()
      || new URL(normalizedUrl).hostname
      || "Supabase target";
    const label = input.payload.label?.trim() || fallbackLabel;

    const { data: inserted, error: insertError } = await input.serviceClient
      .from("connection_profiles_meta")
      .insert({
        label,
        kind: "supabase",
        supabase_url: normalizedUrl,
        project_ref: input.payload.project_ref?.trim() || null,
        db_host: null,
        db_name: null,
        is_active: false,
        is_system: false,
      })
      .select("id")
      .single();

    if (insertError) {
      throw new ApiError(500, "connection_profile_insert_failed", `Nie udalo sie zapisac profilu polaczenia: ${insertError.message}`);
    }

    return String((inserted as { id: string }).id);
  }

  private async getPublicTablesForConnection(input: {
    supabase_url: string;
    service_role_key: string;
  }): Promise<string[]> {
    try {
      const client = createClient(input.supabase_url, input.service_role_key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });

      const { data, error } = await client.rpc("get_public_tables");
      if (error || !data) {
        return [];
      }

      return (data as Array<{ table_name: string }>)
        .map((item) => item.table_name)
        .filter((item): item is string => typeof item === "string")
        .sort((left, right) => left.localeCompare(right));
    } catch {
      return [];
    }
  }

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
    serviceClient?: SupabaseClient;
  }): Promise<{ success: boolean; api_ok?: boolean; db_ok?: boolean; schema_version?: string | null; issues: string[]; profile_id?: string | null; tables?: string[] }> {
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

      const probe = await this.probeSupabase({
        supabaseUrl: resolved.supabase_url,
        anonKey: resolved.anon_key,
        serviceRoleKey: resolved.service_role_key,
      });

      let profileId: string | null = null;
      let tables: string[] = [];

      if (probe.success && input.serviceClient) {
        profileId = await this.ensureConnectionProfileForSupabase({
          serviceClient: input.serviceClient,
          payload: input.payload,
          resolved,
        });
        tables = await this.getPublicTablesForConnection({
          supabase_url: resolved.supabase_url,
          service_role_key: resolved.service_role_key,
        });
      }

      return {
        success: probe.success,
        api_ok: probe.api_ok,
        db_ok: probe.db_ok,
        schema_version: probe.schema_version,
        issues: probe.issues,
        profile_id: profileId,
        tables,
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
      profile_id: null,
      tables: [],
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
      const probe = await this.probeSupabase({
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

    let sourceProbe: { success: boolean; schemaVersion: string | null; issues: string[] };
    let sourceKindForJob: string;
    let sourceProfileRefForJob: string;

    if (sourceProfileId === "current") {
      const currentRuntime = await this.resolveCurrentRuntimeSource();
      const probe = await this.probeSupabase({
        supabaseUrl: currentRuntime.supabase_url,
        anonKey: currentRuntime.anon_key,
        serviceRoleKey: currentRuntime.service_role_key,
      });

      sourceProbe = {
        success: probe.success,
        schemaVersion: probe.schema_version,
        issues: probe.issues,
      };
      sourceKindForJob = "current";
      sourceProfileRefForJob = "current";
    } else {
      const source = await this.getProfileById(input.serviceClient, sourceProfileId);
      sourceProbe = await this.probeProfileSchemaVersion(source);
      sourceKindForJob = source.kind;
      sourceProfileRefForJob = source.id;
    }

    const target = await this.getProfileById(input.serviceClient, targetProfileId);
    const targetProbe = await this.probeProfileSchemaVersion(target);

    const issues = Array.from(new Set([
      ...sourceProbe.issues.map((issue) => `source:${issue}`),
      ...targetProbe.issues.map((issue) => `target:${issue}`),
    ]));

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
        source_profile_ref: sourceProfileRefForJob,
        target_profile_ref: target.id,
        source_kind: sourceKindForJob,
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
        source_profile_id: sourceProfileRefForJob,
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

  private async markPipelineFailed(input: {
    serviceClient: SupabaseClient;
    actorUserId: string;
    job: MigrationJobRow;
    failedStage: string;
    message: string;
  }): Promise<MigrationJobRow> {
    const existingCutover = ensureRecord(input.job.cutover_result_json);
    const existingIssues = this.extractIssuesFromJobJson(existingCutover);
    const issues = Array.from(new Set([...existingIssues, input.message]));

    const patch = {
      status: "failed",
      started_at: input.job.started_at ?? nowIso(),
      finished_at: nowIso(),
      cutover_result_json: {
        ...existingCutover,
        failed_stage: input.failedStage,
        failed_at: nowIso(),
        issues,
      },
    };

    const updatedJob = await this.updateJobRow({
      serviceClient: input.serviceClient,
      jobId: input.job.id,
      patch,
    });

    await writeAuditLog({
      serviceClient: input.serviceClient,
      actorUserId: input.actorUserId,
      action: "migration.failed",
      entityType: "migration_job",
      entityId: input.job.id,
      details: {
        failed_stage: input.failedStage,
        issues,
      },
    });

    return updatedJob;
  }

  async syncStorage(params: StorageSyncInput): Promise<StorageSyncResult> {
    const issues: string[] = [];
    const bucketsSynced: string[] = [];
    let synced = 0;
    let failed = 0;

    const sourceUrl = normalizeSupabaseUrl(params.sourceSupabase.supabase_url);
    const targetUrl = normalizeSupabaseUrl(params.targetSupabase.supabase_url);

    const sourceAuthHeaders = {
      apikey: params.sourceSupabase.service_role_key,
      Authorization: `Bearer ${params.sourceSupabase.service_role_key}`,
    };

    const targetAuthHeaders = {
      apikey: params.targetSupabase.service_role_key,
      Authorization: `Bearer ${params.targetSupabase.service_role_key}`,
    };

    const sourceBucketsResponse = await fetch(`${sourceUrl}/storage/v1/bucket`, {
      method: "GET",
      headers: sourceAuthHeaders,
    });

    if (!sourceBucketsResponse.ok) {
      return {
        success: false,
        synced,
        failed,
        buckets_synced: bucketsSynced,
        issues: [`source_bucket_list_failed:${sourceBucketsResponse.status}`],
      };
    }

    const sourceBucketsJson = await sourceBucketsResponse.json() as Array<Record<string, unknown>>;
    const sourceBuckets = sourceBucketsJson
      .map((entry) => (typeof entry.id === "string" ? entry.id : typeof entry.name === "string" ? entry.name : null))
      .filter((value): value is string => Boolean(value));

    const targetBucketsResponse = await fetch(`${targetUrl}/storage/v1/bucket`, {
      method: "GET",
      headers: targetAuthHeaders,
    });

    if (!targetBucketsResponse.ok) {
      return {
        success: false,
        synced,
        failed,
        buckets_synced: bucketsSynced,
        issues: [`target_bucket_list_failed:${targetBucketsResponse.status}`],
      };
    }

    const targetBucketsJson = await targetBucketsResponse.json() as Array<Record<string, unknown>>;
    const targetBucketSet = new Set(
      targetBucketsJson
        .map((entry) => (typeof entry.id === "string" ? entry.id : typeof entry.name === "string" ? entry.name : null))
        .filter((value): value is string => Boolean(value)),
    );

    const requestedBuckets = params.buckets.length > 0
      ? params.buckets
      : sourceBuckets;

    for (const bucket of requestedBuckets) {
      if (!sourceBuckets.includes(bucket)) {
        issues.push(`source_bucket_missing:${bucket}`);
        continue;
      }

      if (!targetBucketSet.has(bucket)) {
        const createBucketResponse = await fetch(`${targetUrl}/storage/v1/bucket`, {
          method: "POST",
          headers: {
            ...targetAuthHeaders,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            id: bucket,
            name: bucket,
            public: false,
          }),
        });

        if (!createBucketResponse.ok && createBucketResponse.status !== 409) {
          issues.push(`target_bucket_create_failed:${bucket}:${createBucketResponse.status}`);
          continue;
        }

        targetBucketSet.add(bucket);
      }

      // MVP limit: up to 1000 objects per bucket to keep sync bounded and predictable.
      const listResponse = await fetch(`${sourceUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
        method: "POST",
        headers: {
          ...sourceAuthHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prefix: "",
          limit: 1000,
          offset: 0,
          sortBy: { column: "name", order: "asc" },
        }),
      });

      if (!listResponse.ok) {
        issues.push(`source_object_list_failed:${bucket}:${listResponse.status}`);
        continue;
      }

      const objectList = await listResponse.json() as Array<Record<string, unknown>>;
      if (objectList.length >= 1000) {
        issues.push(`bucket_object_limit_reached:${bucket}`);
      }

      for (const item of objectList) {
        const name = typeof item.name === "string" ? item.name : null;
        if (!name) continue;

        const objectPath = encodeObjectPath(name);
        const sourceObjectUrl = `${sourceUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;
        const targetObjectUrl = `${targetUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;

        try {
          const downloadResponse = await this.fetchWithTimeout(sourceObjectUrl, {
            method: "GET",
            headers: sourceAuthHeaders,
          }, 30_000);

          if (!downloadResponse.ok) {
            failed += 1;
            issues.push(`source_object_download_failed:${bucket}/${name}:${downloadResponse.status}`);
            continue;
          }

          const fileBuffer = Buffer.from(await downloadResponse.arrayBuffer());

          const uploadResponse = await this.fetchWithTimeout(targetObjectUrl, {
            method: "POST",
            headers: {
              ...targetAuthHeaders,
              "x-upsert": "true",
              "Content-Type": downloadResponse.headers.get("content-type") || "application/octet-stream",
            },
            body: fileBuffer,
          }, 30_000);

          if (!uploadResponse.ok) {
            failed += 1;
            issues.push(`target_object_upload_failed:${bucket}/${name}:${uploadResponse.status}`);
            continue;
          }

          synced += 1;
        } catch (error) {
          failed += 1;
          issues.push(`storage_sync_error:${bucket}/${name}:${error instanceof Error ? error.message : "unknown"}`);
        }
      }

      bucketsSynced.push(bucket);
    }

    return {
      success: failed === 0 && issues.length === 0,
      synced,
      failed,
      buckets_synced: bucketsSynced,
      issues,
    };
  }

  async runMigrationPipeline(input: {
    jobId: string;
    serviceClient: SupabaseClient;
    actorUserId: string;
  }): Promise<{ job: MigrationJobRow }> {
    let tmpExportPath: string | null = null;
    let failedStage = "queued";

    const { job: initialJob } = await this.getJob({
      serviceClient: input.serviceClient,
      jobId: input.jobId,
    });

    let job = initialJob;

    if (!["queued", "pending"].includes(job.status)) {
      throw new ApiError(409, "invalid_state_transition", "Pipeline można uruchomić tylko dla statusu queued/pending.");
    }

    try {
      failedStage = "running";
      job = await this.updateJobRow({
        serviceClient: input.serviceClient,
        jobId: job.id,
        patch: {
          status: "running",
          started_at: job.started_at ?? nowIso(),
          finished_at: null,
        },
      });

      const sourceEndpoint = await this.resolvePipelineSupabaseEndpoint({
        serviceClient: input.serviceClient,
        profileRef: job.source_profile_ref,
        role: "source",
      });

      const targetEndpoint = await this.resolvePipelineSupabaseEndpoint({
        serviceClient: input.serviceClient,
        profileRef: job.target_profile_ref,
        role: "target",
      });

      failedStage = "export";
      const exportResponse = await this.callDbManagementFunction({
        supabase_url: sourceEndpoint.supabase_url,
        service_role_key: sourceEndpoint.service_role_key,
        action: "export-data",
        payload: { tables: null },
      });

      const exportPayload = await this.resolveExportPayload({
        source: sourceEndpoint,
        exportResponse,
      });

      tmpExportPath = await this.persistTempExportPayload(job.id, exportPayload);

      failedStage = "import";
      await this.callDbManagementFunction({
        supabase_url: targetEndpoint.supabase_url,
        service_role_key: targetEndpoint.service_role_key,
        action: "import-data",
        payload: {
          backup_data: exportPayload,
          mode: "restore",
        },
      });

      let storageSyncResult: StorageSyncResult | null = null;
      if (job.includes_storage) {
        failedStage = "storage_sync";
        storageSyncResult = await this.syncStorage({
          sourceSupabase: {
            supabase_url: sourceEndpoint.supabase_url,
            service_role_key: sourceEndpoint.service_role_key,
          },
          targetSupabase: {
            supabase_url: targetEndpoint.supabase_url,
            service_role_key: targetEndpoint.service_role_key,
          },
          buckets: [],
        });
      }

      failedStage = "verify";
      const verifyProbe = await this.probeSupabase({
        supabaseUrl: targetEndpoint.supabase_url,
        anonKey: targetEndpoint.anon_key,
        serviceRoleKey: targetEndpoint.service_role_key,
      });

      const preflight = ensureRecord(job.preflight_result_json);
      const checks = ensureRecord(preflight.checks);
      const sourceSchemaVersion = typeof checks.source_schema_version === "string"
        ? checks.source_schema_version
        : null;

      const verifyIssues = [...verifyProbe.issues];
      if (sourceSchemaVersion && verifyProbe.schema_version && sourceSchemaVersion !== verifyProbe.schema_version) {
        verifyIssues.push("schema_version_mismatch_after_import");
      }

      if (!verifyProbe.success || verifyIssues.length > 0) {
        throw new ApiError(409, "migration_verify_failed", `Weryfikacja migracji nieudana: ${verifyIssues.join(" | ")}`);
      }

      const nextPreflight = {
        ...preflight,
        verify: {
          checked_at: nowIso(),
          source_schema_version: sourceSchemaVersion,
          target_schema_version: verifyProbe.schema_version,
          issues: verifyIssues,
        },
      };

      const nextCutover = {
        ...ensureRecord(job.cutover_result_json),
        storage_sync: storageSyncResult,
      };

      job = await this.updateJobRow({
        serviceClient: input.serviceClient,
        jobId: job.id,
        patch: {
          status: "ready_for_cutover",
          finished_at: null,
          preflight_result_json: nextPreflight,
          cutover_result_json: nextCutover,
        },
      });

      await writeAuditLog({
        serviceClient: input.serviceClient,
        actorUserId: input.actorUserId,
        action: "migration.ready_for_cutover",
        entityType: "migration_job",
        entityId: job.id,
        details: {
          target_profile_id: job.target_profile_ref,
          includes_storage: job.includes_storage,
        },
      });

      return { job };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Nieznany błąd pipeline migracji.";
      await this.markPipelineFailed({
        serviceClient: input.serviceClient,
        actorUserId: input.actorUserId,
        job,
        failedStage,
        message,
      });
      throw error;
    } finally {
      await this.removeTempExportPayload(tmpExportPath);
    }
  }

  async cutoverJob(input: {
    serviceClient: SupabaseClient;
    actorUserId: string;
    jobId: string;
  }): Promise<{
    success: boolean;
    rolled_back: boolean;
    guidance?: string[];
    post_check: { api_ok: boolean; db_ok: boolean; schema_version: string | null };
    job: MigrationJobRow;
  }> {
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

    const preCutoverProbe = await this.probeSupabase({
      supabaseUrl: resolved.supabase_url,
      anonKey: resolved.anon_key,
      serviceRoleKey: resolved.service_role_key,
    });

    if (!preCutoverProbe.success) {
      throw new ApiError(409, "preflight_failed", `Cutover preflight failed: ${preCutoverProbe.issues.join(" | ")}`);
    }

    const previousRuntimeConfig = await this.runtimeStore.load();
    if (!previousRuntimeConfig) {
      throw new ApiError(503, "missing_runtime_config", "Brak poprzedniej konfiguracji runtime do ewentualnego rollbacku.");
    }

    await this.runtimeStore.save({
      initialized_at: nowIso(),
      initialization_mode: "attach_existing",
      supabase_url: resolved.supabase_url,
      anon_key: resolved.anon_key,
      service_role_key: resolved.service_role_key,
      schema_version: preCutoverProbe.schema_version,
    });

    const postCheck = await this.probeSupabase({
      supabaseUrl: resolved.supabase_url,
      anonKey: resolved.anon_key,
      serviceRoleKey: resolved.service_role_key,
    });

    if (!postCheck.success) {
      await this.runtimeStore.save(previousRuntimeConfig);

      const guidance = [
        "Cutover nie powiódł się — połączenie z nową bazą jest niedostępne.",
        "Runtime config został przywrócony do poprzedniego stanu.",
        "Sprawdź czy target_supabase_url i service_role_key są poprawne.",
        "Zweryfikuj czy Edge Functions są wdrożone w docelowym projekcie.",
        "Uruchom ponownie migrację po usunięciu przyczyny błędu.",
      ];

      const rollbackReason = postCheck.issues.join(" | ") || "post_check_failed";

      const failedJob = await this.updateJobRow({
        serviceClient: input.serviceClient,
        jobId: job.id,
        patch: {
          status: "failed",
          started_at: job.started_at ?? nowIso(),
          finished_at: nowIso(),
          cutover_result_json: {
            ...ensureRecord(job.cutover_result_json),
            switched_at: nowIso(),
            target_profile_id: targetProfile.id,
            target_kind: targetProfile.kind,
            runtime_supabase_url: resolved.supabase_url,
            schema_version: postCheck.schema_version,
            rolled_back: true,
            rollback_reason: rollbackReason,
            guidance,
            post_check: {
              api_ok: postCheck.api_ok,
              db_ok: postCheck.db_ok,
              schema_version: postCheck.schema_version,
              issues: postCheck.issues,
            },
          },
        },
      });

      await writeAuditLog({
        serviceClient: input.serviceClient,
        actorUserId: input.actorUserId,
        action: "migration.cutover_rolled_back",
        entityType: "migration_job",
        entityId: job.id,
        details: {
          target_profile_id: targetProfile.id,
          rollback_reason: rollbackReason,
          issues: postCheck.issues,
        },
      });

      return {
        success: false,
        rolled_back: true,
        guidance,
        post_check: {
          api_ok: postCheck.api_ok,
          db_ok: postCheck.db_ok,
          schema_version: postCheck.schema_version,
        },
        job: failedJob,
      };
    }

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

    const successfulJob = await this.updateJobRow({
      serviceClient: input.serviceClient,
      jobId: job.id,
      patch: {
        status: "succeeded",
        started_at: job.started_at ?? nowIso(),
        finished_at: nowIso(),
        cutover_result_json: {
          ...ensureRecord(job.cutover_result_json),
          switched_at: nowIso(),
          target_profile_id: targetProfile.id,
          target_kind: targetProfile.kind,
          runtime_supabase_url: resolved.supabase_url,
          schema_version: postCheck.schema_version,
          rolled_back: false,
          post_check: {
            api_ok: postCheck.api_ok,
            db_ok: postCheck.db_ok,
            schema_version: postCheck.schema_version,
            issues: postCheck.issues,
          },
        },
      },
    });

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
      success: true,
      rolled_back: false,
      post_check: {
        api_ok: postCheck.api_ok,
        db_ok: postCheck.db_ok,
        schema_version: postCheck.schema_version,
      },
      job: successfulJob,
    };
  }
}
