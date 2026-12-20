// @vitest-environment node
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { BackupsService } from "../../server/backups/service";

vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  rm: vi.fn(rmOriginal),
}));
async function rmOriginal(path: Parameters<typeof rm>[0], options?: Parameters<typeof rm>[1]) {
  const fs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  return fs.rm(path, options);
}
let root: string;
beforeEach(() => {
  vi.clearAllMocks();
  root = mkdtempSync(join(tmpdir(), "predikta-delete-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
function fixture() {
  mkdirSync(join(root, "artifacts"));
  const path = join(root, "artifacts", "example.tar.gz");
  writeFileSync(path, "synthetic");
  const row = {
    id: "backup",
    backup_key: "example",
    storage_path: path,
    is_default_template: false,
    source_kind: "runtime",
    checksum_sha256: createHash("sha256").update("synthetic").digest("hex"),
  };
  const state = { present: true, pending: false, protect: false, actions: [] as string[] };
  const query = {
    order: async () => ({ data: state.present ? [{ ...row, deletion_token: state.pending ? "token" : null }] : [] }),
    eq: () => query,
    select: () => query,
    maybeSingle: async () => ({ data: state.present ? row : null }),
  };
  const client = {
    from: () => query,
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "claim_backup_deletion") {
        if (state.protect) return { data: null };
        state.pending = true;
        return { data: "token" };
      }
      expect(name).toBe("finish_backup_deletion");
      expect(args.p_token).toBe("token");
      state.actions.push(String(args.p_outcome));
      if (args.p_outcome !== "failed") state.pending = state.present = false;
      return { data: true };
    },
  } as unknown as SupabaseClient;
  const remove = () =>
    new BackupsService(root).deleteBackup({ backupId: row.id, serviceClient: client, actorUserId: "admin" });
  const list = () =>
    new BackupsService(root).listBackups({ appVersion: "1", currentSchemaVersion: null, serviceClient: client });
  return { state, remove, path, list };
}
it("awaria rm zostawia trwały stan i audyt, nowa instancja kończy raz", async () => {
  const { state, remove, path, list } = fixture();
  vi.mocked(rm).mockRejectedValueOnce(new Error("synthetic"));
  await expect(remove()).rejects.toThrow();
  expect(state).toMatchObject({ pending: true, present: true, actions: ["failed"] });
  expect((await list()).backups[0]).toMatchObject({ deletion_pending: true });
  expect(existsSync(path)).toBe(true);
  await remove();
  expect(existsSync(path)).toBe(false);
  await expect(remove()).rejects.toMatchObject({ status: 404 });
  expect(state.actions).toEqual(["failed", "deleted"]);
  expect(rm).toHaveBeenCalledTimes(2);
});
it("brak pliku po przerwaniu operacji nie powtarza rm", async () => {
  const { state, remove, path } = fixture();
  rmSync(path);
  state.pending = true;
  await remove();
  expect(state).toMatchObject({ pending: false, present: false, actions: ["missing"] });
  expect(rm).not.toHaveBeenCalled();
});
it("zmiana szablonu przed blokadą chroni plik", async () => {
  const { state, remove, path } = fixture();
  state.protect = true;
  await expect(remove()).rejects.toMatchObject({ status: 409 });
  expect(existsSync(path)).toBe(true);
  expect(rm).not.toHaveBeenCalled();
});
it("nie usuwa podmienionego pliku", async () => {
  const { remove, path } = fixture();
  writeFileSync(path, "other");
  await expect(remove()).rejects.toThrow();
  expect(existsSync(path)).toBe(true);
  expect(rm).not.toHaveBeenCalled();
});
