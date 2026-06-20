import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..');

const readRel = (relPath: string) => readFileSync(path.resolve(repoRoot, relPath), 'utf8');

describe('deploy script contract', () => {
  it('apply-migrations.sh includes compose.override.yaml in the compose command', () => {
    const script = readRel('deploy/scripts/apply-migrations.sh');

    expect(script).toContain('compose.override.yaml');
  });

  it('smoke-test.sh includes compose.override.yaml in the compose command', () => {
    const script = readRel('deploy/scripts/smoke-test.sh');

    expect(script).toContain('compose.override.yaml');
  });

  it('instance runner compose-up stage includes compose.override.yaml', () => {
    const script = readRel('deploy/scripts/lib/instance-runner.mjs');

    expect(script).toContain('compose.override.yaml');
  });
});
