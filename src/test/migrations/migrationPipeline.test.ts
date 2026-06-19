import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MigrationsService } from "../../../server/migrations/service";
import { ApiError } from "../../../server/backups/errors";
import type { BootstrapRuntimeConfig } from "../../../server/bootstrap/types";

type RuntimeConfig = BootstrapRuntimeConfig;

function createRuntimeStoreMock(initial: RuntimeConfig | null) {
  let current = initial;
  return {
    load: vi.fn(async () => current),
    save: vi.fn(async (next: RuntimeConfig) => {
      current = next;
    }),
    getCurrent: () => current,
  };
}

function createServiceClientStub(initialJob: Record<string, unknown>) {
  let currentJob = { ...initialJob };

  return {
    from: vi.fn((table: string) => {
      if (table === "app_setup_config") {
        return {
          select: () => ({
            limit: () => ({
              maybeSingle: async () => ({
                data: { id: "setup-1" },
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: async () => ({ error: null }),
          }),
          insert: async () => ({ error: null }),
        };
      }

      if (table === "migration_jobs") {
        return {
          update: (patch: Record<string, unknown>) => ({
            eq: () => ({
              select: () => ({
                single: async () => {
                  currentJob = { ...currentJob, ...patch };
                  return { data: currentJob, error: null };
                },
              }),
            }),
          }),
        };
      }

      if (table === "audit_logs") {
        return {
          insert: async () => ({ error: null }),
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    }),
    getCurrentJob: () => currentJob,
  } as unknown as import("@supabase/supabase-js").SupabaseClient & {
    getCurrentJob: () => Record<string, unknown>;
  };
}

class TestableMigrationsService extends MigrationsService {
  private probeQueue: Array<{ success: boolean; api_ok: boolean; db_ok: boolean; schema_version: string | null; issues: string[] }> = [];
  public dbCallMock = vi.fn();

  setProbeQueue(values: Array<{ success: boolean; api_ok: boolean; db_ok: boolean; schema_version: string | null; issues: string[] }>) {
    this.probeQueue = [...values];
  }

  protected async probeSupabase() {
    const next = this.probeQueue.shift();
    if (!next) {
      return { success: true, api_ok: true, db_ok: true, schema_version: "2026.04.19", issues: [] };
    }
    return next;
  }

  protected async callDbManagementFunction(input: { action: string }) {
    return this.dbCallMock(input);
  }
}

describe("Migration pipeline service", () => {
  const envBackup = {
    url: process.env.MIGRATION_SUPABASE_TARGET_PROFILE_URL,
    anon: process.env.MIGRATION_SUPABASE_TARGET_PROFILE_ANON_KEY,
    service: process.env.MIGRATION_SUPABASE_TARGET_PROFILE_SERVICE_ROLE_KEY,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.MIGRATION_SUPABASE_TARGET_PROFILE_URL = "https://target.example.co";
    process.env.MIGRATION_SUPABASE_TARGET_PROFILE_ANON_KEY = "anon-key";
    process.env.MIGRATION_SUPABASE_TARGET_PROFILE_SERVICE_ROLE_KEY = "service-key";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env.MIGRATION_SUPABASE_TARGET_PROFILE_URL = envBackup.url;
    process.env.MIGRATION_SUPABASE_TARGET_PROFILE_ANON_KEY = envBackup.anon;
    process.env.MIGRATION_SUPABASE_TARGET_PROFILE_SERVICE_ROLE_KEY = envBackup.service;
  });

  it("T-21: syncStorage zwraca success=false gdy target storage jest niedostępny", async () => {
    const runtimeStore = createRuntimeStoreMock(null);
    const service = new MigrationsService({ runtimeStore });

    const fetchSpy = vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ id: "avatars" }]), { status: 200, headers: { "Content-Type": "application/json" } }),
      )
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }));

    const result = await service.syncStorage({
      sourceSupabase: { supabase_url: "https://source.example.co", service_role_key: "src-key" },
      targetSupabase: { supabase_url: "https://target.example.co", service_role_key: "tgt-key" },
      buckets: [],
    });

    expect(result.success).toBe(false);
    expect(result.issues.some((issue) => issue.startsWith("target_bucket_list_failed"))).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("T-22: cutoverJob wykonuje rollback gdy post-check nie przechodzi", async () => {
    const previousConfig: RuntimeConfig = {
      initialized_at: "2026-04-19T12:00:00.000Z",
      initialization_mode: "attach_existing",
      supabase_url: "https://previous.example.co",
      anon_key: "prev-anon",
      service_role_key: "prev-service",
      schema_version: "2026.04.18",
    };

    const runtimeStore = createRuntimeStoreMock(previousConfig);
    const service = new TestableMigrationsService({ runtimeStore });
    const serviceClient = createServiceClientStub({
      id: "job-1",
      status: "ready_for_cutover",
      source_profile_ref: "current",
      target_profile_ref: "target-1",
      source_kind: "current",
      target_kind: "supabase",
      freeze_writes: false,
      includes_storage: false,
      preflight_result_json: {},
      cutover_result_json: {},
      requested_by: "profile-1",
      requested_at: "2026-04-19T12:00:00.000Z",
      started_at: null,
      finished_at: null,
    });

    vi.spyOn(service, "getJob").mockResolvedValue({
      job: serviceClient.getCurrentJob(),
    } as Awaited<ReturnType<typeof service.getJob>>);
    (service as unknown as Record<string, unknown>).getProfileById = vi.fn().mockResolvedValue({
      id: "target-1",
      label: "Target Profile",
      kind: "supabase",
      supabase_url: "https://target.example.co",
      project_ref: null,
      db_host: null,
      db_name: null,
      is_active: true,
      is_system: false,
      created_at: nowIsoForTest(),
      updated_at: nowIsoForTest(),
    });

    service.setProbeQueue([
      { success: true, api_ok: true, db_ok: true, schema_version: "2026.04.19", issues: [] },
      { success: false, api_ok: false, db_ok: false, schema_version: null, issues: ["api_probe_failed:503"] },
    ]);
    const result = await service.cutoverJob({
      serviceClient,
      actorUserId: "user-1",
      jobId: "job-1",
    });

    expect(result.success).toBe(false);
    expect(result.rolled_back).toBe(true);
    expect(result.guidance?.length).toBeGreaterThan(0);
    expect(runtimeStore.save).toHaveBeenCalledTimes(2);
    expect(serviceClient.getCurrentJob().status).toBe("failed");
  });

  it("T-23: cutoverJob kończy sukcesem gdy post-check jest OK", async () => {
    const previousConfig: RuntimeConfig = {
      initialized_at: "2026-04-19T12:00:00.000Z",
      initialization_mode: "attach_existing",
      supabase_url: "https://previous.example.co",
      anon_key: "prev-anon",
      service_role_key: "prev-service",
      schema_version: "2026.04.18",
    };

    const runtimeStore = createRuntimeStoreMock(previousConfig);
    const service = new TestableMigrationsService({ runtimeStore });
    const serviceClient = createServiceClientStub({
      id: "job-2",
      status: "ready_for_cutover",
      source_profile_ref: "current",
      target_profile_ref: "target-1",
      source_kind: "current",
      target_kind: "supabase",
      freeze_writes: false,
      includes_storage: false,
      preflight_result_json: {},
      cutover_result_json: {},
      requested_by: "profile-1",
      requested_at: "2026-04-19T12:00:00.000Z",
      started_at: null,
      finished_at: null,
    });

    vi.spyOn(service, "getJob").mockResolvedValue({
      job: serviceClient.getCurrentJob(),
    } as Awaited<ReturnType<typeof service.getJob>>);
    (service as unknown as Record<string, unknown>).getProfileById = vi.fn().mockResolvedValue({
      id: "target-1",
      label: "Target Profile",
      kind: "supabase",
      supabase_url: "https://target.example.co",
      project_ref: null,
      db_host: null,
      db_name: null,
      is_active: true,
      is_system: false,
      created_at: nowIsoForTest(),
      updated_at: nowIsoForTest(),
    });

    service.setProbeQueue([
      { success: true, api_ok: true, db_ok: true, schema_version: "2026.04.19", issues: [] },
      { success: true, api_ok: true, db_ok: true, schema_version: "2026.04.19", issues: [] },
    ]);
    const result = await service.cutoverJob({
      serviceClient,
      actorUserId: "user-1",
      jobId: "job-2",
    });

    expect(result.success).toBe(true);
    expect(result.rolled_back).toBe(false);
    expect(runtimeStore.save).toHaveBeenCalledTimes(1);
    expect(serviceClient.getCurrentJob().status).toBe("succeeded");
  });

  it("T-24: runMigrationPipeline ustawia status failed gdy export-data zwraca błąd", async () => {
    const runtimeStore = createRuntimeStoreMock({
      initialized_at: "2026-04-19T12:00:00.000Z",
      initialization_mode: "attach_existing",
      supabase_url: "https://source.example.co",
      anon_key: "source-anon",
      service_role_key: "source-service",
      schema_version: "2026.04.19",
    });
    const service = new TestableMigrationsService({ runtimeStore });

    const initialJob = {
      id: "job-3",
      status: "queued",
      source_profile_ref: "current",
      target_profile_ref: "target-1",
      source_kind: "current",
      target_kind: "supabase",
      freeze_writes: false,
      includes_storage: false,
      preflight_result_json: { checks: { source_schema_version: "2026.04.19" } },
      cutover_result_json: {},
      requested_by: "profile-1",
      requested_at: "2026-04-19T12:00:00.000Z",
      started_at: null,
      finished_at: null,
    };
    const serviceClient = createServiceClientStub(initialJob);

    vi.spyOn(service, "getJob").mockResolvedValue({ job: initialJob } as Awaited<ReturnType<typeof service.getJob>>);
    (service as unknown as Record<string, unknown>).resolvePipelineSupabaseEndpoint = vi.fn()
      .mockResolvedValueOnce({
        profile_ref: "current",
        kind: "supabase",
        supabase_url: "https://source.example.co",
        anon_key: "source-anon",
        service_role_key: "source-service",
      })
      .mockResolvedValueOnce({
        profile_ref: "target-1",
        kind: "supabase",
        supabase_url: "https://target.example.co",
        anon_key: "target-anon",
        service_role_key: "target-service",
      });

    service.dbCallMock.mockImplementation(({ action }) => {
      if (action === "export-data") {
        throw new ApiError(500, "export_failed", "export_failed");
      }
      return { success: true };
    });

    await expect(
      service.runMigrationPipeline({
        jobId: "job-3",
        serviceClient,
        actorUserId: "user-1",
      }),
    ).rejects.toBeInstanceOf(ApiError);

    const updated = serviceClient.getCurrentJob();
    expect(updated.status).toBe("failed");
    expect((updated.cutover_result_json as Record<string, unknown>).failed_stage).toBe("export");
  });
});

function nowIsoForTest(): string {
  return new Date().toISOString();
}
