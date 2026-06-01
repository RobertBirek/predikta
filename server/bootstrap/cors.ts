import type { IncomingMessage, ServerResponse } from "node:http";

import { CORS_HEADERS } from "./constants";

function parseAllowedOrigins(): Set<string> {
  const values = [
    process.env.APP_BASE_URL,
    process.env.VITE_SUPABASE_URL,
    process.env.DEV_PUBLIC_HOST ? `https://${process.env.DEV_PUBLIC_HOST}` : undefined,
    ...(process.env.ADMINCORE_ALLOWED_ORIGINS ?? "").split(","),
  ];

  return new Set(
    values
      .map((value) => value?.trim())
      .filter((value): value is string => Boolean(value))
      .map((value) => value.replace(/\/$/, "")),
  );
}

export function applyCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
  Object.entries(CORS_HEADERS).forEach(([key, value]) => res.setHeader(key, value));
  res.setHeader("Vary", "Origin");

  const origin = typeof req.headers.origin === "string" ? req.headers.origin.replace(/\/$/, "") : null;
  if (!origin) {
    return;
  }

  const allowedOrigins = parseAllowedOrigins();
  const isLocalDev = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);

  if (allowedOrigins.has(origin) || (process.env.NODE_ENV !== "production" && isLocalDev)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
}
