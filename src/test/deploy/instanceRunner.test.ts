import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- runtime JS module under deploy/scripts
import { createProvisionRunner, parseProvisionArgs } from '../../../deploy/scripts/lib/instance-runner.mjs';

describe('provision runner', () => {
  it('runs deployment stages in order', async () => {
    const stageCalls: string[] = [];
    const runner = createProvisionRunner({
      loadManifest: vi.fn(async () => ({
        app: { slug: 'acme-crm', name: 'Acme CRM', baseUrl: 'https://admin.acmecrm.pl', additionalRedirectUrls: [] },
        supabase: { baseUrl: 'https://supabase.acmecrm.pl', projectId: 'acmecrm' },
        deploy: { composeProjectName: 'acmecrm', dataRoot: './volumes', bindIp: '127.0.0.1', webPort: 8080, kongPort: 8000, studioPort: 3000, metaPort: 8081 },
        version: { app: '0.1.0', gitSha: 'local' },
        images: { web: 'admincore-web:local', api: 'admincore-api:local', functions: 'admincore-functions:local' },
        modules: { disabled: [] },
      })),
      readTemplate: vi.fn(async () => 'COMPOSE_PROJECT_NAME=__SET_COMPOSE_PROJECT_NAME__'),
      renderEnv: vi.fn(() => 'COMPOSE_PROJECT_NAME=acmecrm'),
      writeEnv: vi.fn(async () => {}),
      runStage: vi.fn(async (stage) => {
        stageCalls.push(stage);
      }),
      checkPreflight: vi.fn(async () => {}),
      checkBootstrap: vi.fn(async () => ({ status: 'needs_setup' })),
    });

    await runner.provision({ manifestPath: 'instances/example.instance.yaml' });

    expect(stageCalls).toEqual([
      'render-env',
      'init-instance',
      'generate-secrets',
      'compose-up',
      'apply-migrations',
      'bootstrap-check',
      'smoke-test',
    ]);
  });

  it('stops on the first failing stage', async () => {
    const stageCalls: string[] = [];
    const runner = createProvisionRunner({
      loadManifest: vi.fn(async () => ({
        app: { slug: 'acme-crm', name: 'Acme CRM', baseUrl: 'https://admin.acmecrm.pl', additionalRedirectUrls: [] },
        supabase: { baseUrl: 'https://supabase.acmecrm.pl', projectId: 'acmecrm' },
        deploy: { composeProjectName: 'acmecrm', dataRoot: './volumes', bindIp: '127.0.0.1', webPort: 8080, kongPort: 8000, studioPort: 3000, metaPort: 8081 },
        version: { app: '0.1.0', gitSha: 'local' },
        images: { web: 'admincore-web:local', api: 'admincore-api:local', functions: 'admincore-functions:local' },
        modules: { disabled: [] },
      })),
      readTemplate: vi.fn(async () => 'COMPOSE_PROJECT_NAME=__SET_COMPOSE_PROJECT_NAME__'),
      renderEnv: vi.fn(() => 'COMPOSE_PROJECT_NAME=acmecrm'),
      writeEnv: vi.fn(async () => {}),
      runStage: vi.fn(async (stage) => {
        stageCalls.push(stage);
        if (stage === 'compose-up') throw new Error('boom');
      }),
      checkPreflight: vi.fn(async () => {}),
      checkBootstrap: vi.fn(async () => ({ status: 'needs_setup' })),
    });

    await expect(runner.provision({ manifestPath: 'instances/example.instance.yaml' })).rejects.toThrow(/compose-up/);
    expect(stageCalls).toEqual(['render-env', 'init-instance', 'generate-secrets', 'compose-up']);
  });
});

describe('provision cli args', () => {
  it('parses manifest, dry-run, and skip-smoke flags', () => {
    expect(parseProvisionArgs(['node', 'provision-instance.mjs', '--manifest', 'instances/example.instance.yaml', '--dry-run', '--skip-smoke'])).toEqual({
      manifestPath: 'instances/example.instance.yaml',
      dryRun: true,
      skipSmoke: true,
    });
  });
});

describe('provision runner dry-run', () => {
  it('only renders env and does not run mutating stages', async () => {
    const stageCalls: string[] = [];
    const writeEnv = vi.fn(async () => {});
    const runner = createProvisionRunner({
      loadManifest: vi.fn(async () => ({
        app: { slug: 'acme-crm', name: 'Acme CRM', baseUrl: 'https://admin.acmecrm.pl', additionalRedirectUrls: [] },
        supabase: { baseUrl: 'https://supabase.acmecrm.pl', projectId: 'acmecrm' },
        deploy: { composeProjectName: 'acmecrm', dataRoot: './volumes', bindIp: '127.0.0.1', webPort: 8080, kongPort: 8000, studioPort: 3000, metaPort: 8081 },
        version: { app: '0.1.0', gitSha: 'local' },
        images: { web: 'admincore-web:local', api: 'admincore-api:local', functions: 'admincore-functions:local' },
        modules: { disabled: [] },
      })),
      readTemplate: vi.fn(async () => 'COMPOSE_PROJECT_NAME=__SET_COMPOSE_PROJECT_NAME__'),
      renderEnv: vi.fn(() => 'COMPOSE_PROJECT_NAME=acmecrm'),
      writeEnv,
      runStage: vi.fn(async (stage) => {
        stageCalls.push(stage);
      }),
      checkPreflight: vi.fn(async () => {}),
      checkBootstrap: vi.fn(async () => ({ status: 'needs_setup' })),
    });

    const result = await runner.provision({ manifestPath: 'instances/example.instance.yaml', dryRun: true });

    expect(stageCalls).toEqual(['render-env']);
    expect(writeEnv).not.toHaveBeenCalled();
    expect(result.dryRun).toBe(true);
  });

  it('fails provisioning when bootstrap returns invalid_config or incompatible_version', async () => {
    const runner = createProvisionRunner({
      loadManifest: vi.fn(async () => ({
        app: { slug: 'acme-crm', name: 'Acme CRM', baseUrl: 'https://admin.acmecrm.pl', additionalRedirectUrls: [] },
        supabase: { baseUrl: 'https://supabase.acmecrm.pl', projectId: 'acmecrm' },
        deploy: { composeProjectName: 'acmecrm', dataRoot: './empty-test-root', bindIp: '127.0.0.1', webPort: 8080, kongPort: 8000, studioPort: 3000, metaPort: 8081 },
        version: { app: '0.1.0', gitSha: 'local' },
        images: { web: 'admincore-web:local', api: 'admincore-api:local', functions: 'admincore-functions:local' },
        modules: { disabled: [] },
      })),
      readTemplate: vi.fn(async () => 'COMPOSE_PROJECT_NAME=__SET_COMPOSE_PROJECT_NAME__'),
      writeEnv: vi.fn(async () => {}),
      runStage: vi.fn(async () => {}),
      checkPreflight: vi.fn(async () => {}),
      checkBootstrap: vi.fn(async () => ({ status: 'invalid_config' })),
    });

    await expect(runner.provision({ manifestPath: 'instances/example.instance.yaml' })).rejects.toThrow(/invalid_config/);
  });
});
