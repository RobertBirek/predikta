import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('stack capability contracts', () => {
  it('observes changes without subscribing to private settings, notifications or webhook rows', () => {
    const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/20260603120000_realtime_operational_tables.sql');
    const sql = readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.branding_settings;');
    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.branding_themes;');
    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.webhook_logs;');
    // scripts/checks/access-realtime.sql checks the resulting publication and subscriber RLS.
    for (const [file, filter] of [
      ['src/hooks/useNotifications.ts', 'user_id=eq.${user.id}'],
      ['src/pages/admin/settings/WebhooksSettingsPage.tsx', 'topic=eq.webhooks'],
    ]) {
      const source = readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(source).toMatch(/table: ['"]realtime_refresh['"]/);
      expect(source).toContain(filter);
      expect(source).not.toMatch(/table: ['"](?:app_settings|notifications|webhooks)['"]/);
    }
  });

  it('routes branding theme admin mutations through an Edge Function', () => {
    const functionPath = path.resolve(process.cwd(), 'supabase/functions/branding-themes/index.ts');
    const src = readFileSync(functionPath, 'utf8');

    expect(src).toContain('requireAdminRole');
    expect(src).toContain('createServiceClient');
    expect(src).toContain('branding_theme.updated');
    expect(src).toContain('branding_theme.default_set');
  });
});
