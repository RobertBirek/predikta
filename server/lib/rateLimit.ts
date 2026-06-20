import type { SupabaseClient } from "@supabase/supabase-js";

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export type RateLimitClient = Pick<SupabaseClient, "rpc">;

function isMissingRateLimitRpcError(error: unknown): boolean {
  const rpcError = error as { code?: string; message?: string } | null | undefined;
  return rpcError?.code === "PGRST202"
    || (typeof rpcError?.message === "string" && rpcError.message.includes("Could not find the function public.claim_rate_limit"));
}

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
    if (isMissingRateLimitRpcError(error)) {
      return {
        allowed: true,
        retryAfterSeconds: 0,
      };
    }

    throw error;
  }

  const row = Array.isArray(data) ? data[0] : null;
  return {
    allowed: row?.allowed ?? true,
    retryAfterSeconds: row?.retry_after_seconds ?? 0,
  };
}
