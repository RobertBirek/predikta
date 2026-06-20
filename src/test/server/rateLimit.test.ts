import { describe, expect, it, vi } from 'vitest';

import { claimRateLimit } from '../../../server/lib/rateLimit';

describe('claimRateLimit', () => {
  it('maps the RPC response into a backend-friendly result', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ allowed: false, retry_after_seconds: 42 }],
      error: null,
    });

    const result = await claimRateLimit({ rpc } as never, {
      bucket: 'auth.login',
      key: 'ip:127.0.0.1',
      maxRequests: 5,
      windowSeconds: 600,
    });

    expect(rpc).toHaveBeenCalledWith('claim_rate_limit', {
      _bucket: 'auth.login',
      _key: 'ip:127.0.0.1',
      _max_requests: 5,
      _window_seconds: 600,
    });
    expect(result).toEqual({ allowed: false, retryAfterSeconds: 42 });
  });

  it('falls back to allowing the request when the RPC is missing', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.claim_rate_limit' },
    });

    const result = await claimRateLimit({ rpc } as never, {
      bucket: 'auth.login',
      key: 'ip:127.0.0.1',
      maxRequests: 5,
      windowSeconds: 600,
    });

    expect(result).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });
});
