import type { IncomingMessage, ServerResponse } from "node:http";
import { serveSitemap } from "./sitemap";

import { handleApiKeysRequest } from "../api-keys/router";
import { toApiError } from "../backups/errors";
import { handleBackupsApiRequest } from "../backups/router";
import { applyCorsHeaders } from "../bootstrap/cors";
import { handleBootstrapApiRequest } from "../bootstrap/router";
import { handleAuthApiRequest, requireSessionPolicy } from "../auth/router";
import { handleDrawsApiRequest } from "../domains/draws/router";
import { handleHealthApiRequest } from "../health/router";
import { handleMigrationsApiRequest } from "../migrations/router";
import { handlePaymentsApiRequest } from "../payments/router";
import { handleSecuritySettingsApiRequest } from "../security/router";

export async function handleApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  if ((req.method === "GET" || req.method === "HEAD") && req.url?.split("?")[0] === "/sitemap.xml") {
    await serveSitemap(res);
    return true;
  }
  if (await handleHealthApiRequest(req, res)) {
    return true;
  }

  try {
    await requireSessionPolicy(req);
  } catch (error) {
    const apiError = toApiError(error);
    res.statusCode = apiError.status;
    applyCorsHeaders(req, res);
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: apiError.message, code: apiError.code }));
    return true;
  }

  if (await handleBootstrapApiRequest(req, res)) {
    return true;
  }

  if (await handleAuthApiRequest(req, res)) {
    return true;
  }

  if (await handleBackupsApiRequest(req, res)) {
    return true;
  }

  if (await handleMigrationsApiRequest(req, res)) {
    return true;
  }

  if (await handlePaymentsApiRequest(req, res)) {
    return true;
  }

  if (await handleApiKeysRequest(req, res)) {
    return true;
  }

  if (await handleSecuritySettingsApiRequest(req, res)) {
    return true;
  }

  if (await handleDrawsApiRequest(req, res)) {
    return true;
  }

  return false;
}

export function createApiMiddleware() {
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    handleApiRequest(req, res)
      .then((handled) => {
        if (!handled) {
          next();
        }
      })
      .catch((error: unknown) => {
        const apiError = toApiError(error);
        res.statusCode = apiError.status;
        applyCorsHeaders(req, res);
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: apiError.message, code: apiError.code }));
      });
  };
}
