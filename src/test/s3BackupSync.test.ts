import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const scriptPath = resolve(process.cwd(), "deploy/scripts/s3-backup-sync.mjs");
const scriptUrl = pathToFileURL(scriptPath).href;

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
        { key: "newest.tar.gz", lastModified: new Date("2026-08-02T00:00:00.000Z") },
        { key: "backup-invalid.tar.gz", lastModified: new Date("invalid") },
      ]);
      console.log(entry);
    `);

    expect(output).toBe("newest.tar.gz\n");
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

  it("wybiera najnowszy backup wyłącznie z podanego prefiksu", () => {
    const output = runModule(`
      import { selectLatestArchive } from ${JSON.stringify(scriptUrl)};
      const entry = selectLatestArchive([
        { key: "scratch-full_older.tar.gz", lastModified: new Date("2026-08-01T00:00:00.000Z") },
        { key: "runtime-newer.tar.gz", lastModified: new Date("2026-08-03T00:00:00.000Z") },
        { key: "scratch-full_newest.tar.gz", lastModified: new Date("2026-08-02T00:00:00.000Z") },
      ], "scratch-full_");
      console.log(entry);
    `);

    expect(output).toBe("scratch-full_newest.tar.gz\n");
  });

  it("obsługuje --latest-key przed --download", () => {
    const script = readFileSync(scriptPath, "utf8");

    expect(script.indexOf('process.argv.includes("--latest-key")')).toBeLessThan(
      script.indexOf('const downloadIndex = process.argv.indexOf("--download");'),
    );
  });

  it("nie interpoluje treści odpowiedzi S3 w błędzie", () => {
    const script = readFileSync(scriptPath, "utf8");
    const s3Request = script.slice(
      script.indexOf("async function s3Request"),
      script.indexOf("async function listObjects"),
    );
    const errorMessage = s3Request.match(/throw new Error\(([\s\S]*?)\);/)?.[1] ?? "";

    expect(errorMessage).toBe("`S3 ${method} ${canonicalPath} -> HTTP ${response.status}`");
    expect(errorMessage).not.toContain("text.slice");
    expect(errorMessage).not.toMatch(/\$\{(?:text|body)(?:\.|\})/);
  });

  it("pobiera archiwum strumieniowo z limitem rozmiaru", () => {
    const script = readFileSync(scriptPath, "utf8");

    expect(script).toContain("streamResponseToFile");
    expect(script).toContain("Readable.fromWeb");
    expect(script).toContain("pipeline(");
    expect(script).toContain("--max-bytes");
    expect(script).not.toContain("response.arrayBuffer()");
  });
});
