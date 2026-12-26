import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..');

function readRel(relPath: string): string {
  return readFileSync(path.resolve(repoRoot, relPath), 'utf-8');
}

describe('Container security hardening', () => {
  it('Dockerfile.api runtime stage: USER node:node after COPY and before CMD', () => {
    const dockerfile = readRel('Dockerfile.api');
    const lines = dockerfile.split('\n');

    const copyIndexes: number[] = [];
    const cmdIndexes: number[] = [];
    const userIndexes: number[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^COPY\b/.test(line.trim())) copyIndexes.push(i);
      if (/^CMD\b/.test(line.trim())) cmdIndexes.push(i);
      if (/^USER\s+node:node\b/.test(line.trim())) userIndexes.push(i);
    }

    expect(userIndexes.length, 'Expected at least one USER node:node in runtime stage').toBeGreaterThanOrEqual(1);

    const lastCopy = Math.max(...copyIndexes);
    const firstCmd = Math.min(...cmdIndexes);

    for (const ui of userIndexes) {
      if (ui > lastCopy && ui < firstCmd) return;
    }

    expect.fail('USER node:node must appear after the last COPY and before the first CMD');
  });

  it('Dockerfile.api runtime stage: WORKDIR /app exists', () => {
    const dockerfile = readRel('Dockerfile.api');
    const sections = dockerfile.split(/^FROM\b/gm);
    const runtimeSection = sections[sections.length - 1];

    expect(runtimeSection).toMatch(/^\s*WORKDIR\s+\/app\s*$/m);
  });
});

describe('Compose security options', () => {
  function extractServiceSection(compose: string, serviceName: string): string | null {
    const lines = compose.split('\n');
    const startMarker = `  ${serviceName}:`;
    let start = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] === startMarker) {
        start = i;
        break;
      }
    }
    if (start === -1) return null;

    for (let i = start + 1; i < lines.length; i++) {
      if (lines[i] !== '' && !lines[i].startsWith('    ') && !lines[i].startsWith('\t')) {
        return lines.slice(start, i).join('\n');
      }
    }
    return lines.slice(start).join('\n');
  }

  it('admincore-api has cap_drop ALL, security_opt no-new-privileges, and user node:node', () => {
    const compose = readRel('deploy/compose.yaml');
    const section = extractServiceSection(compose, 'admincore-api');

    if (!section) {
      expect.fail('admincore-api service not found in compose.yaml');
    }

    expect(section).toMatch(/cap_drop:\s*\n\s*- ALL/);
    expect(section).toMatch(/security_opt:\s*\n\s*- ['"]no-new-privileges:true['"]/);
    expect(section).toMatch(/user:\s*['"]node:node['"]/);
  });

  it('admincore-web has cap_drop ALL and security_opt no-new-privileges', () => {
    const compose = readRel('deploy/compose.yaml');
    const section = extractServiceSection(compose, 'admincore-web');

    if (!section) {
      expect.fail('admincore-web service not found in compose.yaml');
    }

    expect(section).toMatch(/cap_drop:\s*\n\s*- ALL/);
    expect(section).toMatch(/security_opt:\s*\n\s*- ['"]no-new-privileges:true['"]/);
  });
});

describe('CI split E2E jobs', () => {
  it('has e2e-smoke-staging job for PRs using E2E_STAGING_URL', () => {
    const ci = readRel('.github/workflows/ci.yml');

    expect(ci).toContain('e2e-smoke-staging:');
    expect(ci).toMatch(/if:\s*github\.event_name\s*==\s*['"]pull_request['"]/);
    expect(ci).toMatch(/E2E_STAGING_URL/);
  });

  it('requires manual approval of an exact SHA for production and smoke tests', () => {
    const ci = readRel('.github/workflows/ci.yml');

    expect(ci).toContain('e2e-smoke-production:');
    expect(ci).toMatch(/environment:\s*production/);
    expect(ci).toMatch(/E2E_PRODUCTION_URL/);
    for (const job of ['deploy', 'e2e-smoke-production']) {
      const block = ci.split(`  ${job}:\n`)[1].split(/\n {2}[a-z-]+:/)[0];
      expect(block).toContain("github.event_name == 'workflow_dispatch' && inputs.release_sha == github.sha");
      expect(block).not.toContain("github.event_name == 'push'");
    }
    expect(ci).toContain('[[ "$REQUESTED_SHA" == "$GITHUB_SHA" ]]');
    expect(ci.indexOf('git show "$GITHUB_SHA:deploy/scripts/lib/compose_release_guard.py"')).toBeGreaterThan(0);
    expect(ci.indexOf('compose_release_guard.py"')).toBeLessThan(ci.indexOf('git merge --ff-only'));
  });

  it('verify job is unchanged and still exists', () => {
    const ci = readRel('.github/workflows/ci.yml');

    expect(ci).toContain('verify:');
    expect(ci).toMatch(/npm run typecheck/);
    expect(ci).toMatch(/npm run lint/);
    expect(ci).toMatch(/npm run test/);
    expect(ci).toMatch(/npm run build/);
  });
});

describe('Playwright config requires E2E_BASE_URL', () => {
  it('throws when E2E_BASE_URL is not set and has no hardcoded default', () => {
    const config = readRel('playwright.config.ts');

    expect(config).toMatch(/if\s*\(\s*!baseURL\s*\)/);
    expect(config).toMatch(/throw new Error\(/);
    expect(config).toMatch(/E2E_BASE_URL/);

    expect(config).not.toMatch(/\?\?\s*['"]https:\/\/admincore\.birek\.online['"]/);
  });
});
