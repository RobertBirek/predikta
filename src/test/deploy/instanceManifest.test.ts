import { describe, expect, it } from 'vitest';
// @ts-expect-error -- runtime JS module under deploy/scripts
import { loadInstanceManifest, validateInstanceManifest } from '../../../deploy/scripts/lib/instance-manifest.mjs';

const validManifest = {
  app: {
    slug: 'acme-crm',
    name: 'Acme CRM',
    baseUrl: 'https://admin.acmecrm.pl',
    additionalRedirectUrls: ['https://admin.acmecrm.pl/dashboard'],
  },
  supabase: {
    baseUrl: 'https://supabase.acmecrm.pl',
    projectId: 'acmecrm',
  },
  deploy: {
    composeProjectName: 'acmecrm',
    dataRoot: './volumes',
    bindIp: '127.0.0.1',
    webPort: 8080,
    kongPort: 8000,
    studioPort: 3000,
    metaPort: 8081,
  },
  version: {
    app: '0.1.0',
    gitSha: 'local',
  },
  images: {
    web: 'admincore-web:local',
    api: 'admincore-api:local',
    functions: 'admincore-functions:local',
  },
  modules: {
    disabled: [],
  },
};

describe('instance manifest', () => {
  it('accepts a minimal valid manifest', () => {
    const manifest = validateInstanceManifest(validManifest);

    expect(manifest.app.slug).toBe('acme-crm');
    expect(manifest.deploy.composeProjectName).toBe('acmecrm');
  });

  it('loads a YAML manifest from disk', async () => {
    const manifest = await loadInstanceManifest('instances/example.instance.yaml');

    expect(manifest.app.name).toBe('Acme CRM');
    expect(manifest.supabase.projectId).toBe('acmecrm');
  });

  it('rejects manifest secrets', () => {
    expect(() => validateInstanceManifest({
      ...validManifest,
      supabase: {
        ...validManifest.supabase,
        serviceRoleKey: 'secret',
      },
    } as never)).toThrow(/secret/i);
  });

  it('rejects invalid topology and unsafe paths', () => {
    expect(() => validateInstanceManifest({
      ...validManifest,
      app: {
        ...validManifest.app,
        slug: '../bad',
        baseUrl: 'not-a-url',
      },
      deploy: {
        ...validManifest.deploy,
        dataRoot: '../outside',
        kongPort: 8080,
      },
    } as never)).toThrow();
  });
});
