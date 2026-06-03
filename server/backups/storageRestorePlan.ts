import type { StorageManifest } from "./types";

export type StorageBucketSnapshot = {
  bucket: string;
  public: boolean;
  objects: Array<{ path: string }>;
};

export type StorageRestorePlan = {
  bucketsToCreate: Array<{ bucket: string; public: boolean }>;
  bucketsWithVisibilityMismatch: Array<{ bucket: string; currentPublic: boolean; targetPublic: boolean }>;
  staleObjects: Array<{ bucket: string; paths: string[] }>;
};

export function buildStorageRestorePlan(
  manifest: StorageManifest,
  currentBuckets: StorageBucketSnapshot[],
): StorageRestorePlan {
  const currentBucketsMap = new Map(currentBuckets.map((bucket) => [bucket.bucket, bucket]));
  const manifestBucketsMap = new Map(manifest.buckets.map((bucket) => [bucket.bucket, bucket]));

  const bucketsToCreate: Array<{ bucket: string; public: boolean }> = [];
  const bucketsWithVisibilityMismatch: Array<{ bucket: string; currentPublic: boolean; targetPublic: boolean }> = [];
  const staleObjects: Array<{ bucket: string; paths: string[] }> = [];

  for (const manifestBucket of manifest.buckets) {
    const currentBucket = currentBucketsMap.get(manifestBucket.bucket);
    const targetPublic = manifestBucket.public ?? false;

    if (!currentBucket) {
      bucketsToCreate.push({ bucket: manifestBucket.bucket, public: targetPublic });
      continue;
    }

    if (currentBucket.public !== targetPublic) {
      bucketsWithVisibilityMismatch.push({
        bucket: manifestBucket.bucket,
        currentPublic: currentBucket.public,
        targetPublic,
      });
    }

    const targetPaths = new Set(manifestBucket.objects.map((objectInfo) => objectInfo.path));
    const stalePaths = currentBucket.objects
      .map((objectInfo) => objectInfo.path)
      .filter((path) => !targetPaths.has(path));

    if (stalePaths.length > 0) {
      staleObjects.push({ bucket: manifestBucket.bucket, paths: stalePaths });
    }
  }

  for (const currentBucket of currentBuckets) {
    if (manifestBucketsMap.has(currentBucket.bucket)) {
      continue;
    }

    const stalePaths = currentBucket.objects.map((objectInfo) => objectInfo.path);
    if (stalePaths.length > 0) {
      staleObjects.push({ bucket: currentBucket.bucket, paths: stalePaths });
    }
  }

  return {
    bucketsToCreate,
    bucketsWithVisibilityMismatch,
    staleObjects,
  };
}
