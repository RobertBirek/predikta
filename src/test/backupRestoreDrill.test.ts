import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { BackupsService } from "../../server/backups/service";

const runId = "0123456789abcdef0123456789abcdef";
const backupIdHash = "a".repeat(64);

function createAuditClient(auditError: { message: string } | null = null) {
  const inserts: Array<Record<string, unknown>> = [];

  return {
    inserts,
    client: {
      from(table: string) {
        expect(table).toBe("audit_logs");
        return {
          insert: async (payload: Record<string, unknown>) => {
            inserts.push(payload);
            return { error: auditError };
          },
        };
      },
    } as unknown as SupabaseClient,
  };
}

describe("restore drill reports", () => {
  it("zapisuje stałego aktora i zredukowane detale rozpoczęcia", async () => {
    const { client, inserts } = createAuditClient();
    const service = new BackupsService(".runtime/backups-test");

    await service.reportRestoreDrill({
      status: "started",
      runId,
      backupIdHash: null,
      stage: "preflight",
      durationMs: 0,
      cleanupResult: "pending",
      serviceClient: client,
    });

    expect(inserts).toEqual([
      {
        user_id: null,
        action: "backup.restore_drill_started",
        entity_type: "backup_restore_drill",
        entity_id: null,
        details: {
          actor: "restore_drill_worker",
          run_id: runId,
          backup_id_hash: null,
          stage: "preflight",
          duration_ms: 0,
          cleanup_result: "pending",
          services_tested: false,
          storage_files_restored: false,
          vault_decryption_tested: false,
        },
        ip_address: null,
      },
    ]);
  });

  it.each([
    ["sukces bez cleanup success", { status: "succeeded", stage: "cleanup", cleanupResult: "pending" }],
    [
      "sukces z nieprawidłowym run id",
      { status: "succeeded", runId: "invalid", stage: "cleanup", cleanupResult: "success" },
    ],
    ["dodatkowy archive_key", { archiveKey: "daily/secret.tar.gz" }],
    ["brakujący backup_id_hash", { backupIdHash: undefined }],
  ])("odrzuca %s przed insertem audytu", async (_description, overrides) => {
    const { client, inserts } = createAuditClient();
    const service = new BackupsService(".runtime/backups-test");

    await expect(
      service.reportRestoreDrill({
        status: "succeeded",
        runId,
        backupIdHash,
        stage: "cleanup",
        durationMs: 42_000,
        cleanupResult: "success",
        serviceClient: client,
        ...overrides,
      } as never),
    ).rejects.toMatchObject({ status: 400, code: "invalid_restore_drill_report" });

    expect(inserts).toEqual([]);
  });

  it("propaguje awarię audytu bez danych sekretu", async () => {
    const secret = "postgres://admin:secret-password@db.internal:5432/postgres";
    const { client } = createAuditClient({ message: `insert failed: ${secret}` });
    const service = new BackupsService(".runtime/backups-test");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      await expect(
        service.reportRestoreDrill({
          status: "failed",
          runId,
          backupIdHash: null,
          stage: "fetch",
          durationMs: 42_000,
          cleanupResult: "success",
          serviceClient: client,
        }),
      ).rejects.toMatchObject({ status: 500, code: "audit_write_failed" });

      expect(consoleError.mock.calls.flat().join(" ")).not.toContain(secret);
    } finally {
      consoleError.mockRestore();
    }
  });
});
