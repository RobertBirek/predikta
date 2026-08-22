import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { BackupsService } from "../../server/backups/service";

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
  it("zapisuje zredukowany audit dla udanego drill restore", async () => {
    const { client, inserts } = createAuditClient();
    const service = new BackupsService(".runtime/backups-test");

    await service.reportRestoreDrill({
      status: "succeeded",
      archiveKey: "daily/backup-2026-08-19.tar.gz.enc",
      stage: "verify",
      durationMs: 42_000,
      serviceClient: client,
    });

    expect(inserts).toEqual([
      {
        user_id: null,
        action: "backup.restore_drill_succeeded",
        entity_type: "backup_restore_drill",
        entity_id: null,
        details: {
          actor_kind: "restore_drill_worker",
          archive_key: "daily/backup-2026-08-19.tar.gz.enc",
          stage: "verify",
          duration_ms: 42_000,
        },
        ip_address: null,
      },
    ]);
  });

  it("redaguje błąd Supabase podczas zapisu audytu", async () => {
    const secret = "postgres://admin:secret-password@db.internal:5432/postgres";
    const { client } = createAuditClient({ message: `insert failed: ${secret}` });
    const service = new BackupsService(".runtime/backups-test");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      await expect(
        service.reportRestoreDrill({
          status: "failed",
          archiveKey: "daily/backup-2026-08-19.tar.gz.enc",
          stage: "signature",
          durationMs: 42_000,
          serviceClient: client,
        }),
      ).rejects.toMatchObject({
        status: 500,
        code: "audit_write_failed",
        message: "Nie udało się zapisać raportu restore drill w audycie.",
      });

      expect(consoleError).toHaveBeenCalledWith("restore drill audit write failed", {
        status: "failed",
        stage: "signature",
        duration_ms: 42_000,
        archive_key_length: 34,
        error_code: "audit_write_failed",
      });
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain(secret);
    } finally {
      consoleError.mockRestore();
    }
  });

  it("zapisuje nieudany raport przed wyborem archiwum", async () => {
    const { client, inserts } = createAuditClient();
    const service = new BackupsService(".runtime/backups-test");

    await service.reportRestoreDrill({
      status: "failed",
      archiveKey: null,
      stage: "unknown",
      durationMs: 0,
      serviceClient: client,
    });

    expect(inserts).toEqual([
      {
        user_id: null,
        action: "backup.restore_drill_failed",
        entity_type: "backup_restore_drill",
        entity_id: null,
        details: {
          actor_kind: "restore_drill_worker",
          archive_key: null,
          stage: "unknown",
          duration_ms: 0,
        },
        ip_address: null,
      },
    ]);
  });

  it("zapisuje nieudany raport preflight workera przed pobraniem archiwum", async () => {
    const { client, inserts } = createAuditClient();
    const service = new BackupsService(".runtime/backups-test");

    await service.reportRestoreDrill({
      status: "failed",
      archiveKey: null,
      stage: "preflight",
      durationMs: 0,
      serviceClient: client,
    });

    expect(inserts[0]?.details).toMatchObject({
      stage: "preflight",
      archive_key: null,
    });
  });

  it("nadal wymaga archiwum i znanego etapu dla udanego raportu", async () => {
    const { client, inserts } = createAuditClient();
    const service = new BackupsService(".runtime/backups-test");

    await expect(
      service.reportRestoreDrill({
        status: "succeeded",
        archiveKey: null,
        stage: "unknown",
        durationMs: 0,
        serviceClient: client,
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: "invalid_restore_drill_report",
    });

    expect(inserts).toEqual([]);
  });

  it("odrzuca nieprawidłowy etap przed insertem audytu", async () => {
    const { client, inserts } = createAuditClient();
    const service = new BackupsService(".runtime/backups-test");

    await expect(
      service.reportRestoreDrill({
        status: "failed",
        archiveKey: "daily/backup.tar.gz.enc",
        stage: "restore",
        durationMs: 1,
        serviceClient: client,
      } as never),
    ).rejects.toMatchObject({
      status: 400,
      code: "invalid_restore_drill_report",
    });

    expect(inserts).toEqual([]);
  });

  it.each([
    ["status", { status: "pending" }],
    ["klucz archiwum zawierający znak kontrolny", { archiveKey: "daily/backup\n.tar.gz.enc" }],
    ["nieprawidłowy czas trwania", { durationMs: 14_400_001 }],
  ])("odrzuca %s przed insertem audytu", async (_description, overrides) => {
    const { client, inserts } = createAuditClient();
    const service = new BackupsService(".runtime/backups-test");

    await expect(
      service.reportRestoreDrill({
        status: "failed",
        archiveKey: "daily/backup.tar.gz.enc",
        stage: "cleanup",
        durationMs: 1,
        serviceClient: client,
        ...overrides,
      } as never),
    ).rejects.toMatchObject({
      status: 400,
      code: "invalid_restore_drill_report",
    });

    expect(inserts).toEqual([]);
  });
});
