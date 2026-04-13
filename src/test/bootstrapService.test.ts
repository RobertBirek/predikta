import { describe, expect, it } from "vitest";

import { BootstrapService } from "../../server/bootstrap/service";
import type { BootstrapRuntimeConfig, RuntimeConfigStoreLike } from "../../server/bootstrap/types";

class InMemoryStore implements RuntimeConfigStoreLike {
  constructor(private readonly value: BootstrapRuntimeConfig | null) {}

  async load() {
    return this.value;
  }

  async save(): Promise<void> {
    return;
  }
}

describe("BootstrapService", () => {
  it("zwraca needs_setup gdy brak runtime config", async () => {
    const service = new BootstrapService({
      store: new InMemoryStore(null),
      minSchemaVersion: "2026.04.13",
    });

    const result = await service.getStatus();

    expect(result.status).toBe("needs_setup");
    expect(result.checks.config_present).toBe(false);
    expect(result.checks.issues.some((issue) => issue.code === "missing_runtime_config")).toBe(true);
  });

  it("zwraca błąd walidacji dla nieprawidłowych credentials", async () => {
    const service = new BootstrapService({
      store: new InMemoryStore(null),
      minSchemaVersion: "2026.04.13",
    });

    const result = await service.testConnection({
      supabase_url: "https://example.supabase.co",
      anon_key: "not-a-jwt",
      service_role_key: "bad-key",
    });

    expect(result.success).toBe(false);
    expect(result.issues.some((issue) => issue.code === "invalid_anon_key")).toBe(true);
    expect(result.issues.some((issue) => issue.code === "invalid_service_role_key")).toBe(true);
  });
});
