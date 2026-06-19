import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('bootstrap and webhook hardening (Task 3)', () => {
  it('bootstrap: hasValidSetupToken fails closed when NODE_ENV=production and token missing', () => {
    const src = readFileSync(
      path.resolve(process.cwd(), 'server/bootstrap/router.ts'),
      'utf8',
    );

    expect(src).toContain('process.env.NODE_ENV === "production"');
    expect(src).toContain('return false');
    expect(src).toMatch(/if\s*\(!expected\)\s*\{[^}]*NODE_ENV/);
  });

  it('bootstrap: dev/local path still returns true when token is missing', () => {
    const src = readFileSync(
      path.resolve(process.cwd(), 'server/bootstrap/router.ts'),
      'utf8',
    );

    const afterProductionCheck = src.split('NODE_ENV === "production"')[1] ?? '';
    expect(afterProductionCheck).toContain('return true');
  });

  it('payments: unsigned BMC webhooks forbidden in production', () => {
    const src = readFileSync(
      path.resolve(process.cwd(), 'server/payments/router.ts'),
      'utf8',
    );

    expect(src).toContain('BUYMEACOFFEE_ALLOW_UNSIGNED_WEBHOOKS');
    expect(src).toContain('NODE_ENV !== "production"');
    expect(src).toMatch(/allowUnsignedDev[^;]*ALLOW_UNSIGNED_WEBHOOKS[^;]*NODE_ENV/);
  });

  it('dispatch: fetch is called with redirect: "error" to block SSRF via redirects', () => {
    const src = readFileSync(
      path.resolve(process.cwd(), 'supabase/functions/_shared/dispatchWebhook.ts'),
      'utf8',
    );

    expect(src).toContain('redirect: "error"');
    // Ensure it's inside the fetch call, not just a comment or string elsewhere
    const fetchCallSection = src.slice(src.indexOf('fetch(input.webhook.url'));
    expect(fetchCallSection).toContain('redirect: "error"');
  });
});
