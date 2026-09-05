import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "..", "..", "..");

const readRel = (relPath: string) => readFileSync(path.resolve(repoRoot, relPath), "utf8");

describe("deploy script contract", () => {
  it("apply-migrations.sh includes compose.override.yaml in the compose command", () => {
    const script = readRel("deploy/scripts/apply-migrations.sh");

    expect(script).toContain("compose.override.yaml");
  });

  it("smoke-test.sh includes compose.override.yaml in the compose command", () => {
    const script = readRel("deploy/scripts/smoke-test.sh");

    expect(script).toContain("compose.override.yaml");
  });

  it("instance runner compose-up stage includes compose.override.yaml", () => {
    const script = readRel("deploy/scripts/lib/instance-runner.mjs");

    expect(script).toContain("compose.override.yaml");
  });

  it(".env.template contains REALTIME_ENC_KEY with __GENERATE_ placeholder", () => {
    const template = readRel("deploy/.env.template");

    expect(template).toContain("REALTIME_ENC_KEY=__GENERATE_REALTIME_ENC_KEY__");
  });

  it("instance-env renders SMTP_PASS as empty (no placeholder leaks to runtime)", () => {
    const script = readRel("deploy/scripts/lib/instance-env.mjs");

    expect(script).toContain("SMTP_PASS=''");
  });

  it("apply-migrations.sh handles missing compose.override.yaml gracefully", () => {
    const script = readRel("deploy/scripts/apply-migrations.sh");

    expect(script).toMatch(/\[ -f .*compose\.override\.yaml/);
  });

  it("apply-migrations.sh does not print the service role key while syncing Vault", () => {
    const script = readRel("deploy/scripts/apply-migrations.sh");

    expect(script).toMatch(/SELECT set_config\('app\.service_role_key'.*\\gset/);
    expect(script).not.toContain("SELECT set_config('app.service_role_key', :'service_role_key', false);");
    expect(script).not.toContain("-v service_role_key=");
    expect(script).toContain('printf "\\\\set service_role_key');
  });

  it("smoke-test.sh handles missing compose.override.yaml gracefully", () => {
    const script = readRel("deploy/scripts/smoke-test.sh");

    expect(script).toMatch(/\[ -f .*compose\.override\.yaml/);
  });
});
