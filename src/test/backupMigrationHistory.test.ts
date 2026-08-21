import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { createMigrationHistorySnapshot } from "../../server/backups/migrationHistory";

const migrationsRoot = resolve(process.cwd(), "supabase", "migrations");

describe("historia migracji backupu", () => {
  it("udostępnia migracje producentowi pod ścieżką obrazu API", () => {
    const dockerfile = readFileSync(resolve(process.cwd(), "Dockerfile.api"), "utf8");

    expect(dockerfile).toContain("COPY supabase/migrations ./supabase/migrations");
    expect(dockerfile).toContain("COPY --from=builder /app/supabase/migrations ./supabase/migrations");
  });

  it("kopiuje rzeczywiste migracje projektu do snapshotu", async () => {
    const outputRoot = mkdtempSync(join(tmpdir(), "predikta-backup-migrations-"));

    try {
      const expectedFiles = (await readdir(migrationsRoot, { withFileTypes: true }))
        .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
        .map((entry) => entry.name)
        .sort();
      const snapshot = await createMigrationHistorySnapshot(outputRoot, migrationsRoot);
      const index = JSON.parse(readFileSync(join(outputRoot, "migration-history", "index.json"), "utf8"));

      expect(expectedFiles.length).toBeGreaterThan(0);
      expect(snapshot.count).toBe(expectedFiles.length);
      expect(index.migrations.map((entry: { file: string }) => entry.file)).toEqual(expectedFiles);
    } finally {
      rmSync(outputRoot, { force: true, recursive: true });
    }
  });

  it("odmawia snapshotu przy braku katalogu migracji", async () => {
    const outputRoot = mkdtempSync(join(tmpdir(), "predikta-backup-migrations-"));

    try {
      await expect(createMigrationHistorySnapshot(outputRoot, join(outputRoot, "missing"))).rejects.toMatchObject({
        code: "migration_history_unavailable",
      });
    } finally {
      rmSync(outputRoot, { force: true, recursive: true });
    }
  });

  it("odmawia snapshotu przy pustym katalogu migracji", async () => {
    const outputRoot = mkdtempSync(join(tmpdir(), "predikta-backup-migrations-"));
    const emptyMigrationsRoot = mkdtempSync(join(tmpdir(), "predikta-empty-migrations-"));

    try {
      await expect(createMigrationHistorySnapshot(outputRoot, emptyMigrationsRoot)).rejects.toMatchObject({
        code: "migration_history_empty",
      });
    } finally {
      rmSync(outputRoot, { force: true, recursive: true });
      rmSync(emptyMigrationsRoot, { force: true, recursive: true });
    }
  });
});
