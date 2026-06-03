import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('stack capability contracts', () => {
  it('keeps operational tables in realtime publication', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20260603120000_realtime_operational_tables.sql',
    );
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.app_settings;');
    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.branding_settings;');
    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.branding_themes;');
    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.webhooks;');
    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.webhook_logs;');
  });

  it('routes branding theme admin mutations through an Edge Function', () => {
    const functionPath = path.resolve(
      process.cwd(),
      'supabase/functions/branding-themes/index.ts',
    );
    const src = readFileSync(functionPath, 'utf8');

    expect(src).toContain('requireAdminRole');
    expect(src).toContain('createServiceClient');
    expect(src).toContain('branding_theme.updated');
    expect(src).toContain('branding_theme.default_set');
  });
});
