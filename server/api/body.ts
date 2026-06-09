import type { IncomingMessage } from "node:http";

import { ApiError } from "../backups/errors";

export type JsonBody = Record<string, unknown>;

export const DEFAULT_JSON_BODY_LIMIT_BYTES = 256 * 1024;

export async function readLimitedRawBody(
  req: IncomingMessage,
  maxBytes = DEFAULT_JSON_BODY_LIMIT_BYTES,
): Promise<Buffer> {
  const headerValue = req.headers["content-length"];
  const contentLength = typeof headerValue === "string" ? Number(headerValue) : Number.NaN;
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new ApiError(413, "request_body_too_large", `Ciało żądania przekracza limit ${maxBytes} B.`);
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += bufferChunk.length;
    if (totalBytes > maxBytes) {
      throw new ApiError(413, "request_body_too_large", `Ciało żądania przekracza limit ${maxBytes} B.`);
    }
    chunks.push(bufferChunk);
  }

  return Buffer.concat(chunks);
}

export async function readLimitedJsonBody(
  req: IncomingMessage,
  maxBytes = DEFAULT_JSON_BODY_LIMIT_BYTES,
): Promise<JsonBody> {
  const raw = (await readLimitedRawBody(req, maxBytes)).toString("utf8").trim();
  if (!raw) return {};

  try {
    return JSON.parse(raw) as JsonBody;
  } catch {
    throw new ApiError(400, "invalid_json", "Nieprawidłowy format JSON w ciele żądania.");
  }
}
