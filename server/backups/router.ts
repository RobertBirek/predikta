import type { IncomingMessage, ServerResponse } from "node:http";
import type { SupabaseClient } from "@supabase/supabase-js";

import { readLimitedJsonBody } from "../api/body";
import { applyCorsHeaders } from "../bootstrap/cors";
import { requireAdminContext, requireRestoreDrillWorkerContext } from "./auth";
import { LIVE_RESTORE_PROFILE, SCRATCH_FULL_RESTORE_PROFILE } from "./constants";
import { ApiError, toApiError } from "./errors";
import { BackupsService } from "./service";
import type { BackupRestoreProfile } from "./types";
import { appendChunkWithinLimit, getBackupUploadHardLimitBytes, getBackupUploadMaxBytes } from "./uploadLimits";
import { claimRateLimit } from "../lib/rateLimit";
import { writeRateLimitExceededResponse } from "../lib/rateLimitResponse";

const backupsService = new BackupsService();

async function enforceBackupRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  auth: { serviceClient: SupabaseClient; userId: string },
  bucket: string,
): Promise<boolean> {
  const { allowed, retryAfterSeconds } = await claimRateLimit(auth.serviceClient, {
    bucket,
    key: `user:${auth.userId}`,
    windowSeconds: 60,
    maxRequests: 10,
  });

  if (!allowed) {
    writeRateLimitExceededResponse(
      req,
      res,
      retryAfterSeconds,
      `Zbyt wiele operacji backupów. Spróbuj ponownie za ${retryAfterSeconds} s.`,
    );
    return false;
  }

  return true;
}

function writeJson(req: IncomingMessage, res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  applyCorsHeaders(req, res);
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

function normalizePath(req: IncomingMessage): string {
  const url = req.url ?? "/";
  return new URL(url, "http://localhost").pathname;
}

function parseLimit(req: IncomingMessage, fallback = 10): number {
  const url = new URL(req.url ?? "/", "http://localhost");
  const raw = Number(url.searchParams.get("limit") ?? fallback);
  if (!Number.isFinite(raw) || raw <= 0) {
    return fallback;
  }
  return Math.min(Math.floor(raw), 50);
}

function parseRestoreProfile(value: unknown): BackupRestoreProfile {
  if (value === undefined || value === LIVE_RESTORE_PROFILE) {
    return LIVE_RESTORE_PROFILE;
  }

  if (value === SCRATCH_FULL_RESTORE_PROFILE) {
    return SCRATCH_FULL_RESTORE_PROFILE;
  }

  throw new ApiError(400, "invalid_restore_profile", "Nieprawidłowy restore_profile backupu.");
}

function parseRestoreDrillReport(body: unknown): {
  status: unknown;
  runId: unknown;
  backupIdHash: unknown;
  stage: unknown;
  durationMs: unknown;
  cleanupResult: unknown;
} {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "invalid_restore_drill_report", "Nieprawidłowy raport restore drill.");
  }

  const record = body as Record<string, unknown>;
  const allowedKeys = new Set(["status", "run_id", "backup_id_hash", "stage", "duration_ms", "cleanup_result"]);
  const keys = Object.keys(record);
  if (keys.length !== allowedKeys.size || keys.some((key) => !allowedKeys.has(key))) {
    throw new ApiError(400, "invalid_restore_drill_report", "Nieprawidłowy raport restore drill.");
  }

  return {
    status: record.status,
    runId: record.run_id,
    backupIdHash: record.backup_id_hash,
    stage: record.stage,
    durationMs: record.duration_ms,
    cleanupResult: record.cleanup_result,
  };
}

async function readRawBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  const headerValue = req.headers["content-length"];
  const contentLength = typeof headerValue === "string" ? Number(headerValue) : Number.NaN;
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new ApiError(413, "backup_upload_too_large", `Archiwum backupu przekracza limit ${maxBytes} B.`);
  }

  for await (const chunk of req) {
    const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes = appendChunkWithinLimit(totalBytes, bufferChunk.length, maxBytes);
    chunks.push(bufferChunk);
  }

  return Buffer.concat(chunks);
}

export async function handleBackupsApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = normalizePath(req);

  if (!path.startsWith("/api/backups")) {
    return false;
  }

  if (req.method === "OPTIONS") {
    writeJson(req, res, 200, { ok: true });
    return true;
  }

  try {
    if (req.method === "POST" && path === "/api/backups/drills/report") {
      const auth = await requireRestoreDrillWorkerContext(req);
      const report = parseRestoreDrillReport(await readLimitedJsonBody(req));
      await backupsService.reportRestoreDrill({
        status: report.status as string,
        runId: report.runId as string,
        backupIdHash: report.backupIdHash as string | null,
        stage: report.stage as string,
        durationMs: report.durationMs as number,
        cleanupResult: report.cleanupResult as string,
        serviceClient: auth.serviceClient,
      });
      writeJson(req, res, 200, { success: true });
      return true;
    }

    const auth = await requireAdminContext(req);

    if (req.method === "POST" && path === "/api/backups/create") {
      if (!(await enforceBackupRateLimit(req, res, auth, "backups.create"))) {
        return true;
      }
      const body = await readLimitedJsonBody(req);
      if (body.source_kind === "scheduled" && !auth.scheduled) {
        throw new ApiError(403, "forbidden", "Tylko harmonogram może utworzyć kopię automatyczną.");
      }
      const result = await backupsService.createBackup(
        {
          actorUserId: auth.userId,
          appVersion: auth.appVersion,
          currentSchemaVersion: auth.currentSchemaVersion,
          label: typeof body.label === "string" ? body.label : undefined,
          sourceKind: auth.scheduled ? "scheduled" : "runtime",
          restoreProfile: parseRestoreProfile(body.restore_profile),
          serviceClient: auth.serviceClient,
        },
        req,
      );
      writeJson(req, res, 200, result);
      return true;
    }

    if (req.method === "GET" && path === "/api/backups") {
      const result = await backupsService.listBackups({
        appVersion: auth.appVersion,
        currentSchemaVersion: auth.currentSchemaVersion,
        serviceClient: auth.serviceClient,
      });
      writeJson(req, res, 200, result);
      return true;
    }

    if (req.method === "GET" && path === "/api/backups/jobs") {
      const result = await backupsService.listRestoreJobs({
        limit: parseLimit(req),
        serviceClient: auth.serviceClient,
      });
      writeJson(req, res, 200, result);
      return true;
    }

    const jobMatch = path.match(/^\/api\/backups\/jobs\/([^/]+)$/);
    if (req.method === "GET" && jobMatch) {
      const result = await backupsService.getRestoreJob({
        jobId: jobMatch[1],
        serviceClient: auth.serviceClient,
      });
      writeJson(req, res, 200, result);
      return true;
    }

    if (req.method === "POST" && path === "/api/backups/uploads") {
      if (!(await enforceBackupRateLimit(req, res, auth, "backups.upload"))) {
        return true;
      }
      const fileName =
        typeof req.headers["x-backup-file-name"] === "string"
          ? req.headers["x-backup-file-name"]
          : "uploaded-backup.tar.gz";

      const uploadLimit = Math.min(getBackupUploadMaxBytes(), getBackupUploadHardLimitBytes());
      const archiveBuffer = await readRawBody(req, uploadLimit);
      if (archiveBuffer.length === 0) {
        writeJson(req, res, 400, { error: "Pusty payload uploadu backupu." });
        return true;
      }

      const result = await backupsService.uploadArchive({
        actorUserId: auth.userId,
        appVersion: auth.appVersion,
        currentSchemaVersion: auth.currentSchemaVersion,
        fileName,
        archiveBuffer,
        serviceClient: auth.serviceClient,
      });

      writeJson(req, res, 200, result);
      return true;
    }

    const uploadRestoreMatch = path.match(/^\/api\/backups\/uploads\/([^/]+)\/restore$/);
    if (req.method === "POST" && uploadRestoreMatch) {
      if (!(await enforceBackupRateLimit(req, res, auth, "backups.restore_upload"))) {
        return true;
      }
      const body = await readLimitedJsonBody(req);
      const result = await backupsService.requestRestoreFromUpload(
        {
          actorUserId: auth.userId,
          appVersion: auth.appVersion,
          currentSchemaVersion: auth.currentSchemaVersion,
          uploadId: uploadRestoreMatch[1],
          confirmDestructive: body.confirm_destructive === true,
          serviceClient: auth.serviceClient,
        },
        req,
      );
      writeJson(req, res, 200, result);
      return true;
    }

    const backupIdMatch = path.match(/^\/api\/backups\/([^/]+)$/);
    if (backupIdMatch) {
      const backupId = backupIdMatch[1];

      if (req.method === "GET") {
        const result = await backupsService.getBackupDetails({
          backupId,
          appVersion: auth.appVersion,
          currentSchemaVersion: auth.currentSchemaVersion,
          serviceClient: auth.serviceClient,
        });

        writeJson(req, res, 200, result);
        return true;
      }

      if (req.method === "DELETE") {
        if (!(await enforceBackupRateLimit(req, res, auth, "backups.delete"))) {
          return true;
        }
        await backupsService.deleteBackup(
          {
            backupId,
            scheduledOnly: auth.scheduled,
            actorUserId: auth.userId,
            serviceClient: auth.serviceClient,
          },
          req,
        );

        writeJson(req, res, 200, { success: true });
        return true;
      }
    }

    const downloadMatch = path.match(/^\/api\/backups\/([^/]+)\/download$/);
    if (req.method === "GET" && downloadMatch) {
      applyCorsHeaders(req, res);
      await backupsService.streamBackupDownload({
        backupId: downloadMatch[1],
        actorUserId: auth.userId,
        serviceClient: auth.serviceClient,
        res,
        req,
      });
      return true;
    }

    const setDefaultMatch = path.match(/^\/api\/backups\/([^/]+)\/set-default$/);
    if (req.method === "POST" && setDefaultMatch) {
      if (!(await enforceBackupRateLimit(req, res, auth, "backups.set_default"))) {
        return true;
      }
      const result = await backupsService.setDefaultTemplate(
        {
          backupId: setDefaultMatch[1],
          actorUserId: auth.userId,
          appVersion: auth.appVersion,
          currentSchemaVersion: auth.currentSchemaVersion,
          serviceClient: auth.serviceClient,
        },
        req,
      );
      writeJson(req, res, 200, result);
      return true;
    }

    const restoreMatch = path.match(/^\/api\/backups\/([^/]+)\/restore$/);
    if (req.method === "POST" && restoreMatch) {
      if (!(await enforceBackupRateLimit(req, res, auth, "backups.restore"))) {
        return true;
      }
      const body = await readLimitedJsonBody(req);
      const result = await backupsService.requestRestore(
        {
          actorUserId: auth.userId,
          appVersion: auth.appVersion,
          currentSchemaVersion: auth.currentSchemaVersion,
          backupId: restoreMatch[1],
          confirmDestructive: body.confirm_destructive === true,
          serviceClient: auth.serviceClient,
        },
        req,
      );
      writeJson(req, res, 200, result);
      return true;
    }

    writeJson(req, res, 404, { error: "Nie znaleziono endpointu backupów." });
    return true;
  } catch (error: unknown) {
    const apiError = toApiError(error);
    writeJson(req, res, apiError.status, {
      error: apiError.message,
      code: apiError.code,
    });
    return true;
  }
}
