import type { SupabaseClient } from "@supabase/supabase-js";

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export type RateLimitClient = Pick<SupabaseClient, "rpc">;

export async function claimRateLimit(
  client: RateLimitClient,
  input: {
    bucket: string;
    key: string;
    maxRequests: number;
    windowSeconds: number;
  },
): Promise<RateLimitResult> {
  const { data, error } = await client.rpc("claim_rate_limit" as never, {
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
