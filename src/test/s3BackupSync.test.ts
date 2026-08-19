import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const scriptUrl = pathToFileURL(resolve(process.cwd(), "deploy/scripts/s3-backup-sync.mjs")).href;

function runModule(source: string) {
  const env = { ...process.env };
  delete env.S3_BACKUP_ENDPOINT;
  delete env.S3_BACKUP_BUCKET;
  delete env.S3_BACKUP_ACCESS_KEY;
  delete env.S3_BACKUP_SECRET_KEY;

  return execFileSync(process.execPath, ["--input-type=module", "--eval", source], {
    encoding: "utf8",
    env,
  });
}

describe("selectLatestArchive", () => {
  it("wybiera archiwum .tar.gz o najnowszej poprawnej dacie bez uruchamiania main przy imporcie", () => {
    const output = runModule(`
      import { selectLatestArchive } from ${JSON.stringify(scriptUrl)};
      const entry = selectLatestArchive([
        { key: "backup-older.tar.gz", lastModified: new Date("2026-08-01T00:00:00.000Z") },
        { key: "notes.txt", lastModified: new Date("2026-08-03T00:00:00.000Z") },
        { key: "backup-newest.tar.gz", lastModified: new Date("2026-08-02T00:00:00.000Z") },
        { key: "backup-invalid.tar.gz", lastModified: new Date("invalid") },
      ]);
      console.log(entry.key);
    `);

    expect(output).toBe("backup-newest.tar.gz\n");
  });

  it("zgłasza błąd, gdy lista nie zawiera poprawnego archiwum .tar.gz", () => {
    const output = runModule(`
      import { selectLatestArchive } from ${JSON.stringify(scriptUrl)};
      try {
        selectLatestArchive([{ key: "notes.txt", lastModified: new Date("2026-08-03T00:00:00.000Z") }]);
      } catch (error) {
        console.log(error.message);
      }
    `);

    expect(output).toBe("Brak archiwów .tar.gz w S3.\n");
  });
});
