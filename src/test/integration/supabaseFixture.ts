import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let serviceClient: SupabaseClient | null = null;
let integrationTeardowns: (() => Promise<void>)[] = [];

export function getSupabaseUrl(): string {
  return process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
}

export function getSupabaseAnonKey(): string {
  return process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';
}

export function getServiceRoleKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

export function isIntegrationAvailable(): boolean {
  return !!(getSupabaseUrl() && getServiceRoleKey());
}

export function createAnonClient(): SupabaseClient {
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey() || getServiceRoleKey();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getServiceClient(): SupabaseClient {
  if (serviceClient) return serviceClient;
  const url = getSupabaseUrl();
  const key = getServiceRoleKey();
  if (!url || !key) throw new Error('Supabase integration not configured');
  serviceClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return serviceClient;
}

export function registerTeardown(fn: () => Promise<void>): void {
  integrationTeardowns.push(fn);
}

export async function runTeardowns(): Promise<void> {
  for (const fn of integrationTeardowns) {
    try { await fn(); } catch { /* ignore cleanup errors */ }
  }
  integrationTeardowns = [];
  serviceClient = null;
}

export function resetFixtureState(): void {
  integrationTeardowns = [];
  serviceClient = null;
}
