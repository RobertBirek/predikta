import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { BackupsService } from "../../../server/backups/service";

const cryptoCliSource = join(process.cwd(), "server/backups/archive-crypto-cli.ts");

describe("backup archive crypto CLI", () => {
  it("odszyfrowuje archiwum zaszyfrowane przez BackupsService", async () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-archive-crypto-"));
    const backupsRoot = join(directory, "backups");
    const payloadDirectory = join(directory, "payload");
    const sourceArchive = join(directory, "source.tar.gz");
    const decryptedArchive = join(directory, "decrypted.tar.gz");
    const encryptionKey = "backup-archive-crypto-test-key";
    const previousEncryptionKey = process.env.BACKUP_ENCRYPTION_KEY;

    try {
      process.env.BACKUP_ENCRYPTION_KEY = encryptionKey;
      execFileSync("mkdir", ["-p", payloadDirectory]);
      writeFileSync(join(payloadDirectory, "payload.txt"), "server-produced encrypted archive\n", "utf8");
      execFileSync("tar", ["-czf", sourceArchive, "-C", payloadDirectory, "."]);

      const service = new BackupsService(backupsRoot);
      const { upload } = await service.uploadArchive({
        actorUserId: "00000000-0000-0000-0000-000000000001",
        appVersion: "test",
        currentSchemaVersion: null,
        fileName: "backup.tar.gz",
        archiveBuffer: readFileSync(sourceArchive),
        serviceClient: {} as SupabaseClient,
      });

      const decrypt = spawnSync(
        "node",
        ["--experimental-strip-types", cryptoCliSource, "decrypt", upload.archive_path, decryptedArchive],
        {
          encoding: "utf8",
          env: { ...process.env, BACKUP_ENCRYPTION_KEY: encryptionKey },
        },
      );
      expect(decrypt.status).toBe(0);
      expect(readFileSync(decryptedArchive)).toEqual(readFileSync(sourceArchive));
    } finally {
      if (previousEncryptionKey === undefined) {
        delete process.env.BACKUP_ENCRYPTION_KEY;
      } else {
        process.env.BACKUP_ENCRYPTION_KEY = previousEncryptionKey;
      }
      rmSync(directory, { force: true, recursive: true });
    }
  });
});
