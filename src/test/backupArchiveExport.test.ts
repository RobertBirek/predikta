import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { decryptArchiveFile } from "../../server/backups/archive-crypto";
import { BackupsService } from "../../server/backups/service";

function createBackupClient(): SupabaseClient {
  return {
    storage: {
      listBuckets: async () => ({ data: [], error: null }),
    },
    from(table: string) {
      if (["draw_results", "draw_result_tiers", "profiles", "draw_games"].includes(table)) {
        return {
          select: async () => ({ count: 0, error: null }),
        };
      }

      if (table === "app_releases") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: { id: "release-1" }, error: null }),
                }),
              }),
            }),
          }),
          insert: async () => ({ error: null }),
        };
      }

      if (table === "backup_catalog") {
        return {
          insert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: async () => ({
                data: {
                  ...payload,
                  id: "00000000-0000-4000-8000-000000000001",
                  created_at: "2026-08-22T00:00:00.000Z",
                },
                error: null,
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

      throw new Error(`Nieobsługiwana tabela testowa: ${table}`);
    },
  } as unknown as SupabaseClient;
}

describe("eksport archiwum backupu", () => {
  it("nie umieszcza katalogu staging storage-files w wyprodukowanym archiwum zewnętrznym", async () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-export-"));
    const binDirectory = join(directory, "bin");
    const pgDump = join(binDirectory, "pg_dump");
    const decryptedArchive = join(directory, "outer.tar.gz");
    const signingKey = "test-backup-signing-key";
    const originalEnvironment = {
      BACKUP_PG_DSN: process.env.BACKUP_PG_DSN,
      BACKUP_DB_URL: process.env.BACKUP_DB_URL,
      BACKUP_SIGNING_KEY: process.env.BACKUP_SIGNING_KEY,
      BACKUP_ENCRYPTION_KEY: process.env.BACKUP_ENCRYPTION_KEY,
      BOOTSTRAP_CONFIG_ENCRYPTION_KEY: process.env.BOOTSTRAP_CONFIG_ENCRYPTION_KEY,
      PATH: process.env.PATH,
    };

    try {
      mkdirSync(binDirectory, { recursive: true });
      writeFileSync(
        pgDump,
        '#!/usr/bin/env bash\nfor argument in "$@"; do\n  case "$argument" in\n    --file=*) printf \'%s\\n\' \'-- test dump\' > "${argument#--file=}" ;;\n  esac\ndone\n',
        "utf8",
      );
      chmodSync(pgDump, 0o755);
      process.env.BACKUP_PG_DSN = "postgresql://test";
      delete process.env.BACKUP_DB_URL;
      process.env.BACKUP_SIGNING_KEY = signingKey;
      delete process.env.BACKUP_ENCRYPTION_KEY;
      delete process.env.BOOTSTRAP_CONFIG_ENCRYPTION_KEY;
      process.env.PATH = `${binDirectory}:${originalEnvironment.PATH ?? ""}`;

      const { backup } = await new BackupsService(join(directory, "backups")).createBackup({
        actorUserId: "00000000-0000-4000-8000-000000000002",
        appVersion: "test",
        currentSchemaVersion: "20260822000000",
        serviceClient: createBackupClient(),
      });
      await decryptArchiveFile(backup.storage_path, decryptedArchive, signingKey);
      const entries = execFileSync("tar", ["-tzf", decryptedArchive], { encoding: "utf8" }).split("\n").filter(Boolean);
      const normalizedEntries = entries.map((entry) => entry.replace(/^(?:\.\/)+/, "").replace(/\/$/, ""));
      const expectedFiles = new Set([
        "manifest.json",
        "signature.json",
        "checksums.json",
        "roles.sql",
        "schema.sql",
        "data.sql",
        "storage.tar.gz",
        "storage-manifest.json",
        "migration-history/index.json",
      ]);
      const expectedDirectories = new Set(["", "migration-history"]);

      expect(normalizedEntries).toContain("signature.json");
      expect(
        normalizedEntries.every(
          (entry) =>
            expectedFiles.has(entry) || expectedDirectories.has(entry) || /^migration-history\/[^/]+\.sql$/.test(entry),
        ),
      ).toBe(true);
      expect(normalizedEntries.some((entry) => entry.startsWith("storage-files/"))).toBe(false);
    } finally {
      for (const [name, value] of Object.entries(originalEnvironment)) {
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
      rmSync(directory, { force: true, recursive: true });
    }
  });
});
