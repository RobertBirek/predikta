import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DOCKERIGNORE_PATH = path.resolve(process.cwd(), ".dockerignore");

function readDockerignore(): string[] {
  return readFileSync(DOCKERIGNORE_PATH, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

describe("Docker build context hardening", () => {
  const lines = readDockerignore();

  it("excludes .env files", () => {
    expect(lines).toContain(".env");
    expect(lines).toContain(".env.*");
  });

  it("excludes deploy/.env variants", () => {
    expect(lines).toContain("deploy/.env");
    expect(lines).toContain("deploy/.env.*");
  });

  it("excludes deploy/compose.override*", () => {
    expect(lines).toContain("deploy/compose.override*");
  });

  it("excludes log files", () => {
    expect(lines).toContain("*.log");
    expect(lines).toContain("logs");
  });

  it("excludes docs/superpowers/", () => {
    expect(lines).toContain("docs/superpowers/");
  });

  it("includes only the backup health script from deploy/scripts", () => {
    expect(lines.filter((line) => line.includes("deploy/scripts"))).toEqual([
      "deploy/scripts/**",
      "!deploy/scripts/lib/backup-health.sh",
    ]);
  });

  it("excludes .backups/", () => {
    expect(lines).toContain(".backups/");
  });

  it("excludes deploy/volumes and deploy/volumes*", () => {
    expect(lines).toContain("deploy/volumes");
    expect(lines).toContain("deploy/volumes*");
  });

  it("allowlists .env.example at root", () => {
    expect(lines).toContain("!.env.example");
  });

  it("allowlists deploy/.env.example", () => {
    expect(lines).toContain("!deploy/.env.example");
  });

  it("allowlists deploy/.env.template", () => {
    expect(lines).toContain("!deploy/.env.template");
  });

  it("preserves existing essential entries", () => {
    expect(lines).toContain("node_modules");
    expect(lines).toContain("dist");
    expect(lines).toContain(".git");
    expect(lines).toContain(".runtime");
    expect(lines).toContain("coverage");
  });

  it("allowlist entries appear after their corresponding exclude patterns for Docker last-match-wins semantics", () => {
    const envExampleIdx = lines.indexOf("!.env.example");
    const envStarIdx = lines.indexOf(".env.*");

    const deployEnvExampleIdx = lines.indexOf("!deploy/.env.example");
    const deployEnvTemplateIdx = lines.indexOf("!deploy/.env.template");
    const deployEnvStarIdx = lines.indexOf("deploy/.env.*");

    expect(envExampleIdx).toBeGreaterThan(envStarIdx);

    expect(deployEnvExampleIdx).toBeGreaterThan(deployEnvStarIdx);
    expect(deployEnvTemplateIdx).toBeGreaterThan(deployEnvStarIdx);
  });
});
