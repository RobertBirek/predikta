import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { supabase } from '@/integrations/supabase/client';
import { isProfileAllowedToLogin } from '@/lib/authLoginGuards';
import { validateProviderToggleSafety } from '@/lib/authProvidersSafety';
import { shouldShowMaintenanceScreen } from '@/lib/maintenanceModeGuards';
import { filterOwnNotificationsResult, sanitizeOwnProfileResult } from '@/lib/rlsReadGuards';
import {
  MASKED_SECRET_VALUE,
  getMaskedSmtpSettings,
  getWebhook,
  listWebhooks,
} from '@/lib/securitySettingsApi';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('P0 security scenarios', () => {
  it('T-01: user nie mo�e czyta� profilu innego u�ytkownika', () => {
    const currentUserId = 'user-a';
    const foreignProfile = { user_id: 'user-b', first_name: 'Jan' };

    const result = sanitizeOwnProfileResult(currentUserId, foreignProfile);

    expect(result).toBeNull();
  });

  it('T-02: user nie mo�e czyta� notyfikacji innego u�ytkownika', () => {
    const currentUserId = 'user-a';
    const notifications = [
      { id: 'n-1', user_id: 'user-a', title: 'Own' },
      { id: 'n-2', user_id: 'user-b', title: 'Foreign' },
    ];

    const result = filterOwnNotificationsResult(currentUserId, notifications);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('n-1');
  });

  it('T-03: admin bez permission nie mo�e wykona� krytycznej akcji (kontrakt has_permission)', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20260407053342_d116f398-172a-4876-bbf5-24b669c77c19.sql',
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.has_permission');
    expect(sql).toContain('JOIN public.role_permissions');
    expect(sql).toContain('p.code = _permission');
  });

  it('T-04: suspended user nie mo�e si� zalogowa�', () => {
    const profile = { account_status: 'suspended', deleted_at: null };

    expect(isProfileAllowedToLogin(profile)).toBe(false);
  });

  it('T-05: deleted user nie mo�e si� zalogowa�', () => {
    const profile = { account_status: 'active', deleted_at: '2026-04-19T08:00:00.000Z' };

    expect(isProfileAllowedToLogin(profile)).toBe(false);
  });

  it('T-06: nie mo�na wy��czy� wszystkich metod logowania', () => {
    const providers = [{ id: 'email', is_enabled: true }];

    const validation = validateProviderToggleSafety(providers, 'email', false);

    expect(validation.allowed).toBe(false);
    expect(validation.code).toBe('critical_safety_rule_blocked');
  });

  it('T-07: nie mo�na usun�� ostatniego super_admina (kontrakt triggera)', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20260411120000_security_hardening.sql',
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.prevent_last_super_admin_loss()');
    expect(sql).toContain('CREATE TRIGGER trg_prevent_last_super_admin_loss');
    expect(sql).toContain('Nie mo');
  });

  it('T-08: maintenance mode nie blokuje admina', () => {
    expect(shouldShowMaintenanceScreen(true, true)).toBe(false);
    expect(shouldShowMaintenanceScreen(true, false)).toBe(true);
  });

  it('T-09: sekrety SMTP i webhook nie wracaj� do klienta', async () => {
    vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'smtp_settings_safe') {
        return {
          select: () => ({
            limit: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'smtp-1',
                  host: 'smtp.example.com',
                  port: 587,
                  username: 'mailer',
                  encryption_type: 'tls',
                  sender_name: 'Core Admin',
                  sender_email: 'noreply@example.com',
                  is_active: true,
                  created_at: '2026-04-19T08:00:00.000Z',
                  updated_at: '2026-04-19T08:00:00.000Z',
                  password: 'SUPER_SECRET',
                },
                error: null,
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }

      if (table === 'webhooks') {
        const row = {
          id: 'wh-1',
          name: 'Webhook A',
          url: 'https://example.com/webhook',
          events: ['user.created'],
          is_active: true,
          created_at: '2026-04-19T08:00:00.000Z',
          updated_at: '2026-04-19T08:00:00.000Z',
          secret: 'WH_SECRET',
        };

        return {
          select: () => ({
            order: async () => ({ data: [row], error: null }),
            eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }

      throw new Error(`Unexpected table: ${table}`);
    });

    const smtp = await getMaskedSmtpSettings();
    const webhooks = await listWebhooks();
    const webhook = await getWebhook('wh-1');

    expect(smtp).not.toBeNull();
    expect(smtp).not.toHaveProperty('password');
    expect(smtp?.password_display).toBe(MASKED_SECRET_VALUE);

    expect(webhooks[0]).not.toHaveProperty('secret');
    expect(webhook).not.toHaveProperty('secret');
  });

  it('T-10: audit_logs.ip_address ma typ inet w migracji kontraktowej', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20260619210000_audit_logs_ip_address_inet.sql',
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('ALTER TABLE public.audit_logs');
    expect(sql).toContain('ALTER COLUMN ip_address TYPE inet');
    expect(sql).toContain("USING NULLIF(ip_address, '')::inet");
  });

  it('T-11: profiles.last_login_at ma backendowy RPC i blokadę bezpośredniego update', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20260619211000_add_profiles_last_login_at.sql',
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.mark_profile_last_login()');
    expect(sql).toContain("set_config('app.profile_last_login_update', 'on', true)");
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.prevent_direct_profile_last_login_mutation()');
    expect(sql).toContain('trg_prevent_direct_profile_last_login_mutation');
    expect(sql).toContain('Zmiana last_login_at wymaga zaufanej ścieżki backendowej');
  });

  it('T-12: profiles.locale ma domyślny język i pole not null', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20260619212000_add_profiles_locale.sql',
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('ALTER TABLE public.profiles');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS locale text NOT NULL DEFAULT \'pl\'');
  });

  it('T-13: profiles.address_line_1 i address_line_2 sa backfillowane z legacy address', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20260620200000_add_profiles_address_lines.sql',
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('ALTER TABLE public.profiles');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS address_line_1 text DEFAULT \'\'');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS address_line_2 text DEFAULT \'\'');
    expect(sql).toContain('SET address_line_1 = COALESCE(address, \'\')');
  });

  it('T-14: profiles.account_status jest enumem z invited i bez legacy check constraint', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20260620203000_add_profiles_account_status_enum.sql',
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain("CREATE TYPE public.profile_account_status AS ENUM ('active', 'inactive', 'suspended', 'invited')");
    expect(sql).toContain('ALTER COLUMN account_status TYPE public.profile_account_status');
    expect(sql).toContain("ALTER COLUMN account_status SET DEFAULT 'active'::public.profile_account_status");
    expect(sql).toContain('DROP CONSTRAINT IF EXISTS profiles_account_status_check');
  });

  it('T-15: groups i user_groups dostaja metadata aktywnosci i przypisania', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20260620204000_add_groups_assignment_metadata.sql',
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('ALTER TABLE public.groups');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL');
    expect(sql).toContain('ALTER TABLE public.user_groups');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS assigned_at timestamptz');
    expect(sql).toContain('UPDATE public.user_groups');
    expect(sql).toContain('SET assigned_at = COALESCE(created_at, now())');
  });

  it('T-16: rate_limits ma tabele i RPC claim_rate_limit', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20260620205000_add_rate_limits.sql',
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.rate_limits');
    expect(sql).toContain('bucket text NOT NULL');
    expect(sql).toContain('window_start timestamptz NOT NULL');
    expect(sql).toContain('count integer NOT NULL DEFAULT 0');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.claim_rate_limit');
    expect(sql).toContain('max_requests');
    expect(sql).toContain('window_seconds');
  });
});
