import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('backend request hardening (Task 2)', () => {
  const resolvePath = (filePath: string) =>
    path.resolve(process.cwd(), filePath);

  it('P2-07: migration URL safety rejects loopback/private URLs unless MIGRATION_ALLOW_LOCAL_URLS is set', () => {
    const urlSafetySrc = readFileSync(resolvePath('server/bootstrap/url-safety.ts'), 'utf8');
    const svcSrc = readFileSync(resolvePath('server/migrations/service.ts'), 'utf8');

    expect(urlSafetySrc).toContain('evaluateSupabaseUrlSafety');
    expect(urlSafetySrc).toContain('loopback_host');
    expect(urlSafetySrc).toContain('private_ip');

    expect(svcSrc).toContain('evaluateSupabaseUrlSafety');
    expect(svcSrc).toContain('MIGRATION_ALLOW_LOCAL_URLS');
    expect(svcSrc).toContain('migration_supabase_url_unsafe');
  });

  it('P2-08: backup upload has a hard limit defaulting to 256 MB', () => {
    const uploadLimitsSrc = readFileSync(resolvePath('server/backups/uploadLimits.ts'), 'utf8');
    const routerSrc = readFileSync(resolvePath('server/backups/router.ts'), 'utf8');

    expect(uploadLimitsSrc).toContain('getBackupUploadHardLimitBytes');
    expect(uploadLimitsSrc).toMatch(/256\s*\*\s*1024\s*\*\s*1024/);
    expect(uploadLimitsSrc).toContain('BACKUP_UPLOAD_HARD_LIMIT_BYTES');

    expect(routerSrc).toContain('getBackupUploadHardLimitBytes');
    expect(routerSrc).toContain('Math.min(getBackupUploadMaxBytes(), getBackupUploadHardLimitBytes())');
  });

  it('P2-09: runCommand supports optional timeout, defaults 5 min, kills with SIGTERM then SIGKILL', () => {
    const commandSrc = readFileSync(resolvePath('server/backups/command.ts'), 'utf8');

    expect(commandSrc).toContain('timeout?: number');
    expect(commandSrc).toMatch(/DEFAULT_COMMAND_TIMEOUT_MS\s*=\s*5\s*\*\s*60\s*\*\s*1000/);
    expect(commandSrc).toContain('child.kill("SIGTERM")');
    expect(commandSrc).toContain('child.kill("SIGKILL")');
    expect(commandSrc).toMatch(/GRACE_KILL_MS\s*=\s*5000/);
    expect(commandSrc).toContain('command_timeout');
  });

  it('P2-10: appBaseUrl requires APP_BASE_URL in production, forwarded headers remain in dev', () => {
    const paymentsSrc = readFileSync(resolvePath('server/payments/router.ts'), 'utf8');

    expect(paymentsSrc).toContain('NODE_ENV === "production"');
    expect(paymentsSrc).toContain('APP_BASE_URL jest wymagany w production');
    expect(paymentsSrc).toContain('app_base_url_missing');
    expect(paymentsSrc).toContain('x-forwarded-proto');
    expect(paymentsSrc).toContain('x-forwarded-host');
  });

  it('P2-11: backups mutations use the shared DB rate limiter', () => {
    const routerSrc = readFileSync(resolvePath('server/backups/router.ts'), 'utf8');
    const rateLimitResponseSrc = readFileSync(resolvePath('server/lib/rateLimitResponse.ts'), 'utf8');

    expect(routerSrc).toContain('claimRateLimit');
    expect(routerSrc).toContain('writeRateLimitExceededResponse');
    expect(routerSrc).toContain('backups.create');
    expect(routerSrc).toContain('backups.restore');
    expect(rateLimitResponseSrc).toContain('Retry-After');
  });

  it('P2-12: migration mutations use the shared DB rate limiter', () => {
    const routerSrc = readFileSync(resolvePath('server/migrations/router.ts'), 'utf8');
    const rateLimitResponseSrc = readFileSync(resolvePath('server/lib/rateLimitResponse.ts'), 'utf8');

    expect(routerSrc).toContain('claimRateLimit');
    expect(routerSrc).toContain('writeRateLimitExceededResponse');
    expect(routerSrc).toContain('migrations.start');
    expect(routerSrc).toContain('migrations.run');
    expect(rateLimitResponseSrc).toContain('Retry-After');
  });
});
