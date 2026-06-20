import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { jsonResponse } from "./cors.ts";

export const RATE_LIMIT_ERROR_CODE = "rate_limit_exceeded" as const;

export class RateLimitError extends Error {
  readonly status = 429;
  readonly code = RATE_LIMIT_ERROR_CODE;
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, message = "Zbyt wiele prób. Spróbuj ponownie później.") {
    super(message);
    this.retryAfterSeconds = Math.max(0, Math.floor(retryAfterSeconds));
  }
}

export type RateLimitClient = Pick<SupabaseClient, "rpc">;

export async function claimRateLimit(
  client: RateLimitClient,
  input: {
    bucket: string;
    key: string;
    maxRequests: number;
    windowSeconds: number;
  },
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const { data, error } = await client.rpc("claim_rate_limit", {
    _bucket: input.bucket,
    _key: input.key,
    _max_requests: input.maxRequests,
    _window_seconds: input.windowSeconds,
  } as never);

  if (error) {
    throw error;
  }

  const row = Array.isArray(data) ? data[0] : null;
  return {
    allowed: row?.allowed ?? true,
    retryAfterSeconds: row?.retry_after_seconds ?? 0,
  };
}

export function rateLimitResponse(retryAfterSeconds: number, message = "Zbyt wiele prób. Spróbuj ponownie później."): Response {
  const normalizedRetryAfterSeconds = Math.max(0, Math.floor(retryAfterSeconds));
  return jsonResponse(
    {
      error: message,
      code: RATE_LIMIT_ERROR_CODE,
      retry_after_seconds: normalizedRetryAfterSeconds,
    },
    429,
    { "Retry-After": String(normalizedRetryAfterSeconds) },
  );
}
