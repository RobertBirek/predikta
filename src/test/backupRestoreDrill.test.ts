import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { BackupsService } from "../../server/backups/service";

function createAuditClient() {
  const inserts: Array<Record<string, unknown>> = [];

  return {
    inserts,
    client: {
      from(table: string) {
        expect(table).toBe("audit_logs");
        return {
          insert: async (payload: Record<string, unknown>) => {
            inserts.push(payload);
            return { error: null };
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
      actorUserId: "admin-1",
      status: "succeeded",
      archiveKey: "daily/backup-2026-08-19.tar.gz.enc",
      stage: "verify",
      durationMs: 42_000,
      serviceClient: client,
    });

    expect(inserts).toEqual([
      {
        user_id: "admin-1",
        action: "backup.restore_drill_succeeded",
        entity_type: "backup_restore_drill",
        entity_id: null,
        details: {
          archive_key: "daily/backup-2026-08-19.tar.gz.enc",
          stage: "verify",
          duration_ms: 42_000,
        },
        ip_address: null,
      },
    ]);
  });

  it("odrzuca nieprawidłowy etap przed insertem audytu", async () => {
    const { client, inserts } = createAuditClient();
    const service = new BackupsService(".runtime/backups-test");

    await expect(
      service.reportRestoreDrill({
        actorUserId: "admin-1",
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
        actorUserId: "admin-1",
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
