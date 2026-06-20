import type { IncomingMessage, ServerResponse } from "node:http";
import type { SupabaseClient } from "@supabase/supabase-js";

import { readLimitedJsonBody } from "../api/body";
import { toApiError } from "../backups/errors";
import { applyCorsHeaders } from "../bootstrap/cors";
import { claimRateLimit } from "../lib/rateLimit";
import { writeRateLimitExceededResponse } from "../lib/rateLimitResponse";
import { requireSuperAdminContext } from "./auth";
import { MigrationsService } from "./service";

const migrationsService = new MigrationsService();

async function enforceMigrationRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  auth: { serviceClient: SupabaseClient; userId: string },
  bucket: string,
): Promise<boolean> {
  const { allowed, retryAfterSeconds } = await claimRateLimit(auth.serviceClient, {
    bucket,
    key: `user:${auth.userId}`,
    windowSeconds: 60,
    maxRequests: 5,
  });

  if (!allowed) {
    writeRateLimitExceededResponse(
      req,
      res,
      retryAfterSeconds,
      `Zbyt wiele operacji migracji. Spróbuj ponownie za ${retryAfterSeconds} s.`,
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

function parsePagination(req: IncomingMessage): { page: number; limit: number } {
  const url = new URL(req.url ?? "/api/migrations/jobs", "http://localhost");
  const pageRaw = Number(url.searchParams.get("page") ?? "1");
  const limitRaw = Number(url.searchParams.get("limit") ?? "20");

  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1;
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 100) : 20;

  return { page, limit };
}

export async function handleMigrationsApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = normalizePath(req);

  if (!path.startsWith("/api/migrations")) {
    return false;
  }

  if (req.method === "OPTIONS") {
    writeJson(req, res, 200, { ok: true });
    return true;
  }

  try {
    const auth = await requireSuperAdminContext(req);

    if (req.method === "GET" && path === "/api/migrations/profiles") {
      const result = await migrationsService.listProfiles({
        serviceClient: auth.serviceClient,
      });
      writeJson(req, res, 200, result);
      return true;
    }

    if (req.method === "POST" && path === "/api/migrations/profiles/test") {
      const body = await readLimitedJsonBody(req);
      const result = await migrationsService.testConnection({
        payload: body,
        serviceClient: auth.serviceClient,
      });
      writeJson(req, res, result.success ? 200 : 400, result);
      return true;
    }

    if (req.method === "POST" && path === "/api/migrations/start") {
      if (!(await enforceMigrationRateLimit(req, res, auth, "migrations.start"))) {
        return true;
      }
      const body = await readLimitedJsonBody(req);
      const result = await migrationsService.startMigration({
        payload: body,
        serviceClient: auth.serviceClient,
        actorUserId: auth.userId,
        actorProfileId: auth.profileId,
      });

      if (!result.job) {
        writeJson(req, res, 409, {
          error: "preflight_failed",
          code: "preflight_failed",
          issues: result.issues,
          preflight: result.preflight,
        });
        return true;
      }

      writeJson(req, res, 200, result);
      return true;
    }

    if (req.method === "GET" && path === "/api/migrations/jobs") {
      const pagination = parsePagination(req);
      const result = await migrationsService.listJobs({
        serviceClient: auth.serviceClient,
        page: pagination.page,
        limit: pagination.limit,
      });
      writeJson(req, res, 200, result);
      return true;
    }

    const jobMatch = path.match(/^\/api\/migrations\/jobs\/([^/]+)$/);
    if (req.method === "GET" && jobMatch) {
      const result = await migrationsService.getJob({
        serviceClient: auth.serviceClient,
        jobId: jobMatch[1],
      });
      writeJson(req, res, 200, result);
      return true;
    }

    const cutoverMatch = path.match(/^\/api\/migrations\/jobs\/([^/]+)\/cutover$/);
    if (req.method === "POST" && cutoverMatch) {
      if (!(await enforceMigrationRateLimit(req, res, auth, "migrations.cutover"))) {
        return true;
      }
      const result = await migrationsService.cutoverJob({
        serviceClient: auth.serviceClient,
        actorUserId: auth.userId,
        jobId: cutoverMatch[1],
      });
      writeJson(req, res, 200, result);
      return true;
    }

    const runMatch = path.match(/^\/api\/migrations\/jobs\/([^/]+)\/run$/);
    if (req.method === "POST" && runMatch) {
      if (!(await enforceMigrationRateLimit(req, res, auth, "migrations.run"))) {
        return true;
      }
      const jobId = runMatch[1];
      const { job } = await migrationsService.getJob({
        serviceClient: auth.serviceClient,
        jobId,
      });

      if (!["queued", "pending"].includes(job.status)) {
        writeJson(req, res, 409, {
          error: "Pipeline można uruchomić tylko dla statusu queued/pending.",
          code: "invalid_state_transition",
        });
        return true;
      }

      void migrationsService
        .runMigrationPipeline({
          jobId,
          serviceClient: auth.serviceClient,
          actorUserId: auth.userId,
        })
        .catch((err) => {
          console.error("migration pipeline execution failed:", err);
        });

      writeJson(req, res, 202, { queued: true, job_id: jobId });
      return true;
    }

    writeJson(req, res, 404, { error: "Nie znaleziono endpointu migracji." });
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
