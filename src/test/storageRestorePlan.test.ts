import { describe, expect, it } from "vitest";

import { buildStorageRestorePlan } from "../../server/backups/storageRestorePlan";
import type { StorageManifest } from "../../server/backups/types";

function createManifest(): StorageManifest {
  return {
    total_objects: 2,
    buckets: [
      {
        bucket: "avatars",
        public: true,
        object_count: 2,
        objects: [
          { path: "users/a.png", size_bytes: 1, mime_type: "image/png", last_modified: null, etag: null },
          { path: "users/b.png", size_bytes: 1, mime_type: "image/png", last_modified: null, etag: null },
        ],
      },
      {
        bucket: "branding",
        public: false,
        object_count: 0,
        objects: [],
      },
    ],
  };
}

describe("storage restore plan", () => {
  it("wykrywa buckety do utworzenia i nadmiarowe obiekty", () => {
    const plan = buildStorageRestorePlan(createManifest(), [
      {
        bucket: "avatars",
        public: true,
        objects: [
          { path: "users/a.png" },
          { path: "users/legacy.png" },
        ],
      },
      {
        bucket: "uploads",
        public: false,
        objects: [
          { path: "tmp/file.txt" },
        ],
      },
    ]);

    expect(plan.bucketsToCreate).toEqual([{ bucket: "branding", public: false }]);
    expect(plan.staleObjects).toEqual([
      { bucket: "avatars", paths: ["users/legacy.png"] },
      { bucket: "uploads", paths: ["tmp/file.txt"] },
    ]);
  });

  it("zgłasza mismatch widoczności bucketu", () => {
    const plan = buildStorageRestorePlan(createManifest(), [
      {
        bucket: "avatars",
        public: false,
        objects: [],
      },
      {
        bucket: "branding",
        public: false,
        objects: [],
      },
    ]);

    expect(plan.bucketsWithVisibilityMismatch).toEqual([
      { bucket: "avatars", currentPublic: false, targetPublic: true },
    ]);
  });
});
