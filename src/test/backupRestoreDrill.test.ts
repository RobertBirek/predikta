import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { BackupsService } from "../../server/backups/service";

const runId = "0123456789abcdef0123456789abcdef";
const backupIdHash = "a".repeat(64);

function createAuditClient(auditError: { message: string } | null = null, thrownError: Error | null = null) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];

  return {
    calls,
    client: {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        if (thrownError) throw thrownError;
        return { error: auditError };
      },
    } as unknown as SupabaseClient,
  };
}

describe("restore drill reports", () => {
  it("zapisuje stałego aktora i zredukowane detale rozpoczęcia", async () => {
    const { client, calls } = createAuditClient();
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

    expect(calls).toEqual([
      {
        fn: "record_restore_drill_audit",
        args: {
          _status: "started",
          _run_id: runId,
          _backup_id_hash: null,
          _stage: "preflight",
          _duration_ms: 0,
          _cleanup_result: "pending",
        },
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
    const { client, calls } = createAuditClient();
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

    expect(calls).toEqual([]);
  });

  it("mapuje atomowo odrzucone przejście na stabilne 409", async () => {
    const { client } = createAuditClient({ message: "restore_drill_invalid_transition" });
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
      }),
    ).rejects.toMatchObject({ status: 409, code: "invalid_restore_drill_transition" });
  });

  it("mapuje wyjątek RPC dla odrzuconego przejścia na stabilne 409", async () => {
    const { client } = createAuditClient(null, new Error("restore_drill_invalid_transition"));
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
      }),
    ).rejects.toMatchObject({ status: 409, code: "invalid_restore_drill_transition" });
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
