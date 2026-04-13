import type { IncomingMessage, ServerResponse } from "node:http";

import { CORS_HEADERS } from "../bootstrap/constants";
import { requireAdminContext } from "./auth";
import { toApiError } from "./errors";
import { BackupsService } from "./service";

const backupsService = new BackupsService();

type JsonBody = Record<string, unknown>;

function writeJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  Object.entries(CORS_HEADERS).forEach(([key, value]) => res.setHeader(key, value));
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

function normalizePath(req: IncomingMessage): string {
  const url = req.url ?? "/";
  return new URL(url, "http://localhost").pathname;
}

async function readJson(req: IncomingMessage): Promise<JsonBody> {
  const chunks: Buffer[] = [];

  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  if (chunks.length === 0) {
    return {};
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return {};
  }

  return JSON.parse(raw) as JsonBody;
}

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];

  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(chunks);
}

export async function handleBackupsApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = normalizePath(req);

  if (!path.startsWith("/api/backups")) {
    return false;
  }

  if (req.method === "OPTIONS") {
    writeJson(res, 200, { ok: true });
    return true;
  }

  try {
    const auth = await requireAdminContext(req);

    if (req.method === "POST" && path === "/api/backups/create") {
      const body = await readJson(req);
      const result = await backupsService.createBackup(
        {
          actorUserId: auth.userId,
          appVersion: auth.appVersion,
          currentSchemaVersion: auth.currentSchemaVersion,
          label: typeof body.label === "string" ? body.label : undefined,
          sourceKind: typeof body.source_kind === "string" ? body.source_kind : "runtime",
          serviceClient: auth.serviceClient,
        },
        req,
      );
      writeJson(res, 200, result);
      return true;
    }

    if (req.method === "GET" && path === "/api/backups") {
      const result = await backupsService.listBackups({
        appVersion: auth.appVersion,
        currentSchemaVersion: auth.currentSchemaVersion,
        serviceClient: auth.serviceClient,
      });
      writeJson(res, 200, result);
      return true;
    }

    const jobMatch = path.match(/^\/api\/backups\/jobs\/([^/]+)$/);
    if (req.method === "GET" && jobMatch) {
      const result = await backupsService.getRestoreJob({
        jobId: jobMatch[1],
        serviceClient: auth.serviceClient,
      });
      writeJson(res, 200, result);
      return true;
    }

    if (req.method === "POST" && path === "/api/backups/uploads") {
      const fileName = typeof req.headers["x-backup-file-name"] === "string"
        ? req.headers["x-backup-file-name"]
        : "uploaded-backup.tar.gz";

      const archiveBuffer = await readRawBody(req);
      if (archiveBuffer.length === 0) {
        writeJson(res, 400, { error: "Pusty payload uploadu backupu." });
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

      writeJson(res, 200, result);
      return true;
    }

    const uploadRestoreMatch = path.match(/^\/api\/backups\/uploads\/([^/]+)\/restore$/);
    if (req.method === "POST" && uploadRestoreMatch) {
      const body = await readJson(req);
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
      writeJson(res, 200, result);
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

        writeJson(res, 200, result);
        return true;
      }

      if (req.method === "DELETE") {
        await backupsService.deleteBackup(
          {
            backupId,
            actorUserId: auth.userId,
            serviceClient: auth.serviceClient,
          },
          req,
        );

        writeJson(res, 200, { success: true });
        return true;
      }
    }

    const downloadMatch = path.match(/^\/api\/backups\/([^/]+)\/download$/);
    if (req.method === "GET" && downloadMatch) {
      Object.entries(CORS_HEADERS).forEach(([key, value]) => res.setHeader(key, value));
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
      writeJson(res, 200, result);
      return true;
    }

    const restoreMatch = path.match(/^\/api\/backups\/([^/]+)\/restore$/);
    if (req.method === "POST" && restoreMatch) {
      const body = await readJson(req);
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
      writeJson(res, 200, result);
      return true;
    }

    writeJson(res, 404, { error: "Nie znaleziono endpointu backupów." });
    return true;
  } catch (error: unknown) {
    const apiError = toApiError(error);
    writeJson(res, apiError.status, {
      error: apiError.message,
      code: apiError.code,
    });
    return true;
  }
}
