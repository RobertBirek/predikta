import { describe, expect, it } from "vitest";

import { BackupsService } from "../../server/backups/service";
import * as backupsAuth from "../../server/backups/auth";
import { hasSuperAdminRole } from "../../server/backups/auth";
import { appendChunkWithinLimit } from "../../server/backups/uploadLimits";

describe("backups security helpers", () => {
  it("dopuszcza tylko role super_admin dla backup managera", () => {
    expect(hasSuperAdminRole(["super_admin"])).toBe(true);
    expect(hasSuperAdminRole(["admin"])).toBe(false);
    expect(hasSuperAdminRole(["user", "admin"])).toBe(false);
  });

  it("odrzuca brakujący i nieprawidłowy token restore drillu", () => {
    const verifyToken = (
      backupsAuth as typeof backupsAuth & {
        hasValidRestoreDrillReportToken?: (token: string | undefined) => boolean;
      }
    ).hasValidRestoreDrillReportToken;

    expect(verifyToken).toBeTypeOf("function");
    if (!verifyToken) return;

    const previousToken = process.env.RESTORE_DRILL_REPORT_TOKEN;
    process.env.RESTORE_DRILL_REPORT_TOKEN = "restore-drill-test-token";
    try {
      expect(verifyToken(undefined)).toBe(false);
      expect(verifyToken("wrong-token")).toBe(false);
      expect(verifyToken("restore-drill-test-token")).toBe(true);
    } finally {
      if (previousToken === undefined) {
        delete process.env.RESTORE_DRILL_REPORT_TOKEN;
      } else {
        process.env.RESTORE_DRILL_REPORT_TOKEN = previousToken;
      }
    }
  });

  it("blokuje upload po przekroczeniu limitu", () => {
    expect(appendChunkWithinLimit(100, 200, 500)).toBe(300);
    expect(() => appendChunkWithinLimit(400, 101, 500)).toThrow("przekracza limit");
  });

  it("blokuje nieprawidłowy uploadId przy restore z uploadu", async () => {
    const service = new BackupsService(".runtime/backups-test");

    await expect(
      service.requestRestoreFromUpload({
        actorUserId: "user-1",
        appVersion: "1.2.3",
        currentSchemaVersion: "2026.04.13",
        uploadId: "../secrets",
        confirmDestructive: true,
        serviceClient: {} as unknown as import("@supabase/supabase-js").SupabaseClient,
      }),
    ).rejects.toMatchObject({
      code: "invalid_upload_id",
      status: 400,
    });
  });
});
