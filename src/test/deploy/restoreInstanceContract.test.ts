import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "..", "..", "..");

describe("restore instance permission contract", () => {
  it("restores runtime-config ownership and secret-file permissions for the API user", () => {
    const script = readFileSync(
      path.resolve(repoRoot, "deploy/scripts/restore-instance.sh"),
      "utf8",
    );

    expect(script).toContain(
      'chown -R 1000:1000 "${DATA_ROOT_PATH}/runtime-config"',
    );
    expect(script).toContain(
      'find "${DATA_ROOT_PATH}/runtime-config" -type f -exec chmod 600 {} +',
    );
  });

  it("initializes runtime directories for the non-root API user", () => {
    const script = readFileSync(
      path.resolve(repoRoot, "deploy/scripts/init-instance.sh"),
      "utf8",
    );

    expect(script).toContain(
      'chown 1000:1000 "${DATA_ROOT}/runtime" "${DATA_ROOT}/runtime-config"',
    );
    expect(script).toContain(
      'chmod 700 "${DATA_ROOT}/runtime" "${DATA_ROOT}/runtime-config"',
    );
  });
});
