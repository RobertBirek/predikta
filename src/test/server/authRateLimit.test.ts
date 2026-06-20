import type { IncomingMessage, ServerResponse } from 'node:http';

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../server/lib/rateLimit', () => ({
  claimRateLimit: vi.fn().mockResolvedValue({ allowed: false, retryAfterSeconds: 30 }),
}));

vi.mock('../../../server/bootstrap/runtime-config-store', () => ({
  RuntimeConfigStore: class {
    load = vi.fn().mockResolvedValue({
      initialized_at: new Date().toISOString(),
      initialization_mode: 'seed_default',
      supabase_url: 'https://example.supabase.co',
      anon_key: 'anon-key',
      service_role_key: 'service-role-key',
      schema_version: '1',
    });
  },
}));

import { handleAuthApiRequest } from '../../../server/auth/router';

function createReq(): IncomingMessage {
  return {
    method: 'POST',
    url: '/api/auth/login',
    headers: {},
    socket: { remoteAddress: '127.0.0.1' },
  } as IncomingMessage;
}

function createRes() {
  let body = '';
  const res = {
    statusCode: 0,
    setHeader: vi.fn(),
    end: vi.fn((value?: string | Buffer | null) => {
      body = typeof value === 'string' ? value : value ? value.toString('utf8') : '';
      return undefined;
    }),
  } as unknown as ServerResponse;

  return { res, getBody: () => body };
}

describe('handleAuthApiRequest', () => {
  it('returns 429 when login exceeds the rate limit', async () => {
    const req = createReq();
    const { res, getBody } = createRes();

    const handled = await handleAuthApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(429);
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '30');
    expect(JSON.parse(getBody())).toMatchObject({
      code: 'rate_limit_exceeded',
      retry_after_seconds: 30,
    });
  });
});
