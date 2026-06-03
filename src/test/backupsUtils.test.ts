import { describe, expect, it } from "vitest";

import { resolveWithinRoot } from "../../server/backups/utils";

describe("backup utils", () => {
  it("pozwala na ścieżkę wewnątrz katalogu backupów", () => {
    expect(resolveWithinRoot("/app/backups", "/app/backups/artifacts/backup.tar.gz"))
      .toBe("/app/backups/artifacts/backup.tar.gz");
  });

  it("pozwala na sam katalog root", () => {
    expect(resolveWithinRoot("/app/backups", "/app/backups"))
      .toBe("/app/backups");
  });

  it("blokuje ścieżkę wychodzącą poza katalog backupów", () => {
    expect(() => resolveWithinRoot("/app/backups", "/app/backups/../secrets.txt"))
      .toThrow("wychodzi poza katalog backupów");
  });
});
