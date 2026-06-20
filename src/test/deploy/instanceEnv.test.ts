import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- runtime JS module under deploy/scripts
import { renderInstanceEnv } from '../../../deploy/scripts/lib/instance-env.mjs';

const templateText = readFileSync(path.resolve(import.meta.dirname, '../../../deploy/.env.template'), 'utf-8');

const manifest = {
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
    disabled: ['payments'],
  },
};

describe('instance env rendering', () => {
  it('renders manifest values into the template', () => {
    const env = renderInstanceEnv(templateText, manifest);

    expect(env).toContain("COMPOSE_PROJECT_NAME='acmecrm'");
    expect(env).toContain("PROJECT_SLUG='acme-crm'");
    expect(env).toContain("APP_BASE_URL='https://admin.acmecrm.pl'");
    expect(env).toContain("VITE_SUPABASE_URL='https://supabase.acmecrm.pl'");
    expect(env).toContain("VITE_SUPABASE_PROJECT_ID='acmecrm'");
    expect(env).toContain('VITE_DISABLED_MODULES=payments');
  });

  it('keeps secret placeholders for generate-secrets.sh', () => {
    const env = renderInstanceEnv(templateText, manifest);

    expect(env).toContain('__GENERATE_JWT_SECRET__');
    expect(env).toContain('__GENERATE_SERVICE_ROLE_KEY__');
    expect(env).toContain('__GENERATE_BACKUP_SIGNING_KEY__');
  });

  it('single-quote escapes values safely for shell sourcing', () => {
    const env = renderInstanceEnv(templateText, manifest);

    expect(env).not.toContain("=Acme CRM");
    expect(env).toContain("SMTP_SENDER_NAME='Acme CRM'");
  });

  it('renders SMTP_PASS as empty string', () => {
    const env = renderInstanceEnv(templateText, manifest);

    expect(env).toContain("SMTP_PASS=''");
  });

  it('rejects manifest values with injection characters', () => {
    const badManifest = {
      ...manifest,
      app: { ...manifest.app, name: "Acme$(id)" },
    };

    expect(() => renderInstanceEnv(templateText, badManifest)).toThrow(/injection/i);
  });

  it('leaves no unresolved __SET_ placeholders after rendering', () => {
    const env = renderInstanceEnv(templateText, manifest);

    const unresolved = [...env.matchAll(/__SET_[A-Z_]+/g)];
    expect(unresolved.length).toBe(0);
  });

  it('rendered env is safe to source in bash', () => {
    const env = renderInstanceEnv(templateText, manifest);
    const lines = env.split('\n').filter((l: string) => l.trim() && !l.startsWith('#'));

    for (const line of lines) {
      expect(line).toMatch(/^[A-Z_][A-Z0-9_]*=/);
    }
  });
});
