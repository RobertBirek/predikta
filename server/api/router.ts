import type { IncomingMessage, ServerResponse } from "node:http";

import { handleApiKeysRequest } from "../api-keys/router";
import { handleBackupsApiRequest } from "../backups/router";
import { applyCorsHeaders } from "../bootstrap/cors";
import { handleBootstrapApiRequest } from "../bootstrap/router";
import { handleHealthApiRequest } from "../health/router";
import { handleMigrationsApiRequest } from "../migrations/router";
import { handlePaymentsApiRequest } from "../payments/router";
import { handleSecuritySettingsApiRequest } from "../security/router";

export async function handleApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  if (await handleHealthApiRequest(req, res)) {
    return true;
  }

  if (await handleBootstrapApiRequest(req, res)) {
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
        const message = error instanceof Error ? error.message : "Nieznany błąd middleware API.";
        res.statusCode = 500;
        applyCorsHeaders(req, res);
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: message }));
      });
  };
}
