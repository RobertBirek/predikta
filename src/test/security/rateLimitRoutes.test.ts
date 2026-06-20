import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('rate limit route contracts', () => {
  it('wires rate limiting into security mutations', () => {
    const router = readFileSync(path.resolve(process.cwd(), 'server/security/router.ts'), 'utf8');

    expect(router).toContain('claimRateLimit');
    expect(router).toContain('writeRateLimitExceededResponse');
    expect(router).toContain('security.webhooks.create');
    expect(router).toContain('security.maintenance.update');
  });

  it('wires rate limiting into api key mutations', () => {
    const router = readFileSync(path.resolve(process.cwd(), 'server/api-keys/router.ts'), 'utf8');

    expect(router).toContain('claimRateLimit');
    expect(router).toContain('writeRateLimitExceededResponse');
    expect(router).toContain('api.keys.create');
    expect(router).toContain('api.keys.rotate');
  });

  it('wires rate limiting into admin-users edge mutations', () => {
    const edgeFunction = readFileSync(path.resolve(process.cwd(), 'supabase/functions/admin-users/index.ts'), 'utf8');
    const edgeRateLimitHelper = readFileSync(path.resolve(process.cwd(), 'supabase/functions/_shared/rateLimit.ts'), 'utf8');
    const nodeRateLimitHelper = readFileSync(path.resolve(process.cwd(), 'server/lib/rateLimitResponse.ts'), 'utf8');

    expect(edgeFunction).toContain('claimRateLimit');
    expect(edgeFunction).toContain('enforceAdminUsersMutationRateLimit');
    expect(edgeFunction).toContain('rateLimitResponse');
    expect(edgeFunction).toContain('action !== "list_users"');
    expect(edgeRateLimitHelper).toContain('Retry-After');
    expect(nodeRateLimitHelper).toContain('Retry-After');
  });
});
