import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const mockFrom = vi.hoisted(() => vi.fn((table: string) => {
  if (table !== 'email_templates') {
    throw new Error(`Unexpected table: ${table}`);
  }

  return {
    select: () => ({
      order: async () => ({
        data: [
          {
            id: 'tpl-1',
            code: 'welcome',
            slug: 'welcome-email',
            name: 'Witamy',
            subject: 'Witamy w aplikacji',
            html_body: '<p>Witamy</p>',
            plain_text_body: 'Witamy',
            is_active: true,
          },
        ],
        error: null,
      }),
    }),
  };
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: mockFrom },
}));

import EmailTemplatesPage from '@/pages/admin/settings/EmailTemplatesPage';

describe('EmailTemplatesPage', () => {
  it('shows the slug for each email template', async () => {
    render(<EmailTemplatesPage />);

    expect(await screen.findByText('welcome-email')).toBeInTheDocument();
  });
});
