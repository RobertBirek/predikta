import { copyFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { MIGRATION_HISTORY_DIR, MIGRATION_INDEX_FILE } from "./constants";
import { ApiError } from "./errors";
import { ensureDir, nowIso, sha256File } from "./utils";

export async function createMigrationHistorySnapshot(
  outputRoot: string,
  migrationsRoot = resolve(process.cwd(), "supabase", "migrations"),
): Promise<{ count: number; latestVersion: string }> {
  const outputDir = resolve(outputRoot, MIGRATION_HISTORY_DIR);

  try {
    await ensureDir(outputDir);
    const files = await readdir(migrationsRoot, { withFileTypes: true });
    const sqlFiles = files
      .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
      .map((entry) => entry.name)
      .sort();

    if (sqlFiles.length === 0) {
      throw new ApiError(500, "migration_history_empty", "Historia migracji backupu nie może być pusta.");
    }

    const migrations = [] as Array<{ file: string; checksum_sha256: string }>;
    for (const fileName of sqlFiles) {
      const sourcePath = resolve(migrationsRoot, fileName);
      const targetPath = resolve(outputDir, fileName);
      await copyFile(sourcePath, targetPath);
      migrations.push({
        file: fileName,
        checksum_sha256: await sha256File(targetPath),
      });
    }

    await writeFile(
      resolve(outputRoot, MIGRATION_INDEX_FILE),
      JSON.stringify({ created_at: nowIso(), migrations }, null, 2),
      "utf8",
    );

    return { count: migrations.length, latestVersion: sqlFiles.at(-1)!.replace(/\.sql$/, "") };
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(500, "migration_history_unavailable", "Nie udało się utworzyć historii migracji backupu.");
  }
}
