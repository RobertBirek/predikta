import { DEFAULT_BACKUP_UPLOAD_MAX_BYTES } from "./constants";
import { ApiError } from "./errors";

export function getBackupUploadMaxBytes(): number {
  const raw = process.env.BACKUP_UPLOAD_MAX_BYTES?.trim();
  if (!raw) {
    return DEFAULT_BACKUP_UPLOAD_MAX_BYTES;
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_BACKUP_UPLOAD_MAX_BYTES;
  }

  return Math.floor(parsed);
}

export function appendChunkWithinLimit(currentBytes: number, chunkLength: number, maxBytes: number): number {
  const nextBytes = currentBytes + chunkLength;
  if (nextBytes > maxBytes) {
    throw new ApiError(
      413,
      "backup_upload_too_large",
      `Archiwum backupu przekracza limit ${maxBytes} B.`,
    );
  }

  return nextBytes;
}
