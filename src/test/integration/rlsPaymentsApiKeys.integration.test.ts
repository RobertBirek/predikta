import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  isIntegrationAvailable,
  createAnonClient,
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

describe('RLS payment tables', () => {
  const anon = createAnonClient();

  itWhenIntegration('anon cannot SELECT from payment_providers', async () => {
    const { data, error } = await anon.from('payment_providers').select('*').limit(1);
    expect(data).toBeNull();
    expect(error?.code).toBe('42501');
  });

  itWhenIntegration('anon cannot SELECT from payment_plans', async () => {
    const { data, error } = await anon.from('payment_plans').select('*').limit(1);
    expect(data).toBeNull();
    expect(error?.code).toBe('42501');
  });

  itWhenIntegration('anon cannot SELECT from payment_transactions', async () => {
    const { data, error } = await anon.from('payment_transactions').select('*').limit(1);
    expect(data).toBeNull();
    expect(error?.code).toBe('42501');
  });

  itWhenIntegration('anon cannot SELECT from user_plan_entitlements', async () => {
    const { data, error } = await anon.from('user_plan_entitlements').select('*').limit(1);
    expect(data).toBeNull();
    expect(error?.code).toBe('42501');
  });
});

describe('RLS API keys tables', () => {
  const anon = createAnonClient();

  itWhenIntegration('anon cannot SELECT from api_keys', async () => {
    const { data, error } = await anon.from('api_keys').select('*').limit(1);
    expect(data).toBeNull();
    expect(error?.code).toBe('42501');
  });
});
