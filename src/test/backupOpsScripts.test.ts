import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const backupHealthLibrary = join(process.cwd(), "deploy/scripts/lib/backup-health.sh");

function runBackupHealthScript(source: string) {
  return execFileSync("bash", ["-ceu", source], { encoding: "utf8" });
}

describe("backup health script helpers", () => {
  it("zapisuje stan atomowo przez plik tymczasowy", () => {
    const source = readFileSync(backupHealthLibrary, "utf8");

    expect(source).toContain('tmp="${file}.tmp.$$"');
    expect(source).toContain('mv "$tmp" "$file"');
  });

  it("zapisuje czas lokalnego sukcesu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");

    try {
      runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
backup_health_set ${JSON.stringify(stateFile)} local_success_at 2026-08-19T02:30:00Z`);

      expect(readFileSync(stateFile, "utf8")).toBe("local_success_at 2026-08-19T02:30:00Z\n");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("normalizuje nowe linie przed zapisem stanu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");

    try {
      runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
backup_health_set ${JSON.stringify(stateFile)} upload $'upload\\nsecret'`);

      expect(readFileSync(stateFile, "utf8")).toBe("upload upload secret\n");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("wskazuje stan przeterminowany tylko po przekroczeniu maksymalnego wieku", () => {
    const result = runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
if backup_health_is_stale 100 80 30; then echo stale; else echo fresh; fi
if backup_health_is_stale 100 80 10; then echo stale; else echo fresh; fi`);

    expect(result).toBe("fresh\nstale\n");
  });
});
