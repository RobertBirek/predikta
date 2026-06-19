import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

const mockUseSystemModules = vi.hoisted(() => vi.fn());
const mockEq = vi.hoisted(() => vi.fn(async () => ({ error: null })));
const mockUpdate = vi.hoisted(() => vi.fn(() => ({ eq: mockEq })));
const mockFrom = vi.hoisted(() => vi.fn(() => ({ update: mockUpdate })));
const mockGetUser = vi.hoisted(() => vi.fn(async () => ({ data: { user: { id: 'user-1' } }, error: null })));

vi.mock('@/hooks/useSystemModules', () => ({
  useSystemModules: () => mockUseSystemModules(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: mockGetUser },
    from: mockFrom,
  },
}));

import AdminModulesPage from '@/pages/admin/AdminModulesPage';

describe('AdminModulesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseSystemModules.mockReturnValue({
      modules: [
        {
          id: 'module-1',
          key: 'webhooks_admin',
          name: 'Webhooks',
          description: 'Konfiguracja webhooków',
          nav_section: 'admin',
          route_path: '/admin/settings/webhooks',
          is_enabled: false,
          is_core: false,
          required_entitlement_key: null,
        },
      ],
      moduleState: {},
      buildDisabledKeys: new Set(),
      loading: false,
      refetch: vi.fn(),
    });
  });

  it('records who toggled the module and when', async () => {
    render(<MemoryRouter><AdminModulesPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('switch'));

    await waitFor(() => {
      expect(mockGetUser).toHaveBeenCalled();
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
        is_enabled: true,
        assigned_by: 'user-1',
        assigned_at: expect.stringMatching(/T/),
      }));
    });
  });
});
