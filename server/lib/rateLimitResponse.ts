import type { IncomingMessage, ServerResponse } from "node:http";

import { applyCorsHeaders } from "../bootstrap/cors";

export const RATE_LIMIT_ERROR_CODE = "rate_limit_exceeded" as const;

export function writeRateLimitExceededResponse(
  req: IncomingMessage,
  res: ServerResponse,
  retryAfterSeconds: number,
  message = "Zbyt wiele prób. Spróbuj ponownie później.",
): void {
  const normalizedRetryAfterSeconds = Math.max(0, Math.floor(retryAfterSeconds));

  res.statusCode = 429;
  applyCorsHeaders(req, res);
  res.setHeader("Retry-After", String(normalizedRetryAfterSeconds));
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify({
      error: message,
      code: RATE_LIMIT_ERROR_CODE,
      retry_after_seconds: normalizedRetryAfterSeconds,
    }),
  );
}
