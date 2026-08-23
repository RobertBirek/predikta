import { describe, expect, it } from "vitest";

import { BackupsService } from "../../server/backups/service";
import {
  evaluatePreflightChecks,
  isExactVersionCompatible,
  isRuntimeLiveRestoreSafe,
} from "../../server/backups/preflight";
import type { BackupManifest } from "../../server/backups/types";

function createManifest(overrides: Partial<BackupManifest> = {}): BackupManifest {
  return {
    backup_format_version: "1.0.0",
    backup_key: "backup-1",
    label: "backup-1",
    app_version: "1.2.3",
    db_schema_version: "2026.04.13",
    source_kind: "runtime",
    created_at: "2026-04-13T00:00:00.000Z",
    includes_roles: true,
    includes_schema: true,
    includes_data: true,
    includes_storage: true,
    record_counts: {
      draw_results: 0,
      draw_result_tiers: 0,
      profiles: 0,
      draw_games: 0,
    },
    live_restore_safe: true,
    restore_profile: "runtime_live_v1",
    excluded_tables: [
      "public.app_releases",
      "public.audit_logs",
      "public.backup_catalog",
      "public.connection_profiles_meta",
      "public.migration_jobs",
      "public.restore_jobs",
    ],
    storage_bucket_scope: "all_except_backups",
    required_files: ["manifest.json"],
    checksums: {
      file: "checksums.json",
      algorithm: "sha256",
    },
    migration_history: {
      count: 0,
      index_file: "migration-history/index.json",
    },
    storage: {
      archive_file: "storage.tar.gz",
      manifest_file: "storage-manifest.json",
      buckets: [],
      object_count: 0,
    },
    ...overrides,
  };
}

describe("Backup preflight helpers", () => {
  it("oznacza backup jako zgodny dla exact app_version + db_schema_version", () => {
    expect(
      isExactVersionCompatible("1.2.3", "2026.04.13", {
        appVersion: "1.2.3",
        currentSchemaVersion: "2026.04.13",
      }),
    ).toBe(true);
  });

  it("odrzuca backup przy niezgodnej wersji aplikacji", () => {
    expect(
      isExactVersionCompatible("1.2.4", "2026.04.13", {
        appVersion: "1.2.3",
        currentSchemaVersion: "2026.04.13",
      }),
    ).toBe(false);
  });

  it("odrzuca backup przy niezgodnej wersji schematu", () => {
    expect(
      isExactVersionCompatible("1.2.3", "2026.04.12", {
        appVersion: "1.2.3",
        currentSchemaVersion: "2026.04.13",
      }),
    ).toBe(false);
  });

  it("oznacza backup jako bezpieczny dla live restore tylko z profilem runtime", () => {
    expect(isRuntimeLiveRestoreSafe(createManifest())).toBe(true);
    expect(isRuntimeLiveRestoreSafe(createManifest({ live_restore_safe: false }))).toBe(false);
  });

  it("traktuje historyczny manifest bez restore profile jako runtime live", () => {
    const manifest = createManifest();
    delete manifest.restore_profile;

    expect(isRuntimeLiveRestoreSafe(manifest)).toBe(true);
  });

  it("zwraca błąd preflight przy brakujących plikach", () => {
    const result = evaluatePreflightChecks({
      manifest: createManifest(),
      context: { appVersion: "1.2.3", currentSchemaVersion: "2026.04.13" },
      missingFiles: ["schema.sql", "data.sql"],
      checksumErrors: [],
    });

    expect(result.required_files_present).toBe(false);
    expect(result.compatible).toBe(false);
    expect(result.errors.some((error) => error.includes("Brak wymaganych plików"))).toBe(true);
  });

  it("zwraca błąd preflight przy checksum mismatch", () => {
    const result = evaluatePreflightChecks({
      manifest: createManifest(),
      context: { appVersion: "1.2.3", currentSchemaVersion: "2026.04.13" },
      missingFiles: [],
      checksumErrors: ["Checksum mismatch: data.sql"],
    });

    expect(result.checksums_valid).toBe(false);
    expect(result.compatible).toBe(false);
    expect(result.errors.some((error) => error.includes("checksums"))).toBe(true);
  });

  it("wymaga confirm_destructive przy żądaniu restore", async () => {
    const service = new BackupsService(".runtime/backups-test");

    await expect(
      service.requestRestore({
        actorUserId: "user-1",
        appVersion: "1.2.3",
        currentSchemaVersion: "2026.04.13",
        backupId: "backup-1",
        confirmDestructive: false,
        serviceClient: {} as unknown as import("@supabase/supabase-js").SupabaseClient,
      }),
    ).rejects.toMatchObject({
      code: "destructive_confirm_required",
      status: 400,
    });
  });
});
