import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  isIntegrationAvailable,
  createAnonClient,
  getServiceClient,
  runTeardowns,
  resetFixtureState,
} from './supabaseFixture';

beforeAll(() => {
  resetFixtureState();
});

afterAll(async () => {
  await runTeardowns();
});

const itWhenIntegration = isIntegrationAvailable() ? it : it.skip;

describe('RLS landing/public tables', () => {
  const anon = createAnonClient();

  itWhenIntegration('anon can INSERT into contact_submissions', async () => {
    const { data, error } = await anon
      .from('contact_submissions')
      .insert({ name: 'Test', email: 'test@example.com', message: 'Test message' })
      .select('id')
      .single();

    expect(error).toBeNull();
    expect(data?.id).toBeDefined();

    if (data?.id) {
      const svc = getServiceClient();
      await svc.from('contact_submissions').delete().eq('id', data.id);
    }
  });

  itWhenIntegration('anon can INSERT into newsletter_subscribers', async () => {
    const { data, error } = await anon
      .from('newsletter_subscribers')
      .insert({ email: 'test-newsletter@example.com' })
      .select('id')
      .single();

    expect(error).toBeNull();
    expect(data?.id).toBeDefined();

    if (data?.id) {
      const svc = getServiceClient();
      await svc.from('newsletter_subscribers').delete().eq('id', data.id);
    }
  });

  itWhenIntegration('anon cannot SELECT from admin_notifications', async () => {
    const { data, error } = await anon
      .from('admin_notifications')
      .select('*')
      .limit(1);

    expect(data).toBeNull();
    expect(error?.code).toBe('42501');
  });

  itWhenIntegration('anon cannot SELECT from webhook_automations', async () => {
    const { data, error } = await anon
      .from('webhook_automations')
      .select('*')
      .limit(1);

    expect(data).toBeNull();
    expect(error?.code).toBe('42501');
  });

  itWhenIntegration('anon cannot SELECT from webhook_automation_logs', async () => {
    const { data, error } = await anon
      .from('webhook_automation_logs')
      .select('*')
      .limit(1);

    expect(data).toBeNull();
    expect(error?.code).toBe('42501');
  });
});
