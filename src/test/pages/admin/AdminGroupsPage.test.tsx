import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

const mockGetUser = vi.hoisted(() => vi.fn());
const mockGroupsOrder = vi.hoisted(() => vi.fn(async () => ({
  data: [
    {
      id: 'group-1',
      slug: 'zespol-a',
      name: 'Zespół A',
      description: 'Pierwsza grupa',
      created_at: '2026-06-20T00:00:00.000Z',
      updated_at: '2026-06-20T00:00:00.000Z',
      is_active: true,
      created_by: 'creator-1',
    },
  ],
  error: null,
})));
const mockUserGroupsSelect = vi.hoisted(() => vi.fn(async () => ({ data: [], error: null })));
const mockProfilesIn = vi.hoisted(() => vi.fn(async () => ({ data: [], error: null })));
const mockGroupsInsert = vi.hoisted(() => vi.fn(async () => ({ error: null })));
const mockGroupsUpdateEq = vi.hoisted(() => vi.fn(async () => ({ error: null })));
const mockGroupsUpdate = vi.hoisted(() => vi.fn(() => ({ eq: mockGroupsUpdateEq })));
const mockFrom = vi.hoisted(() => vi.fn((table: string) => {
  if (table === 'groups') {
    return {
      select: () => ({ order: mockGroupsOrder }),
      insert: mockGroupsInsert,
      update: mockGroupsUpdate,
      delete: vi.fn(),
    };
  }

  if (table === 'user_groups') {
    return {
      select: () => mockUserGroupsSelect(),
      delete: vi.fn(),
    };
  }

  if (table === 'profiles') {
    return {
      select: () => ({ in: mockProfilesIn }),
    };
  }

  throw new Error(`Unexpected table: ${table}`);
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: mockGetUser },
    from: mockFrom,
  },
}));

vi.mock('@/features/shared/helpers/messages', async () => {
  const actual = await vi.importActual<typeof import('@/features/shared/helpers/messages')>(
    '@/features/shared/helpers/messages',
  );
  return {
    ...actual,
    notify: {
      error: vi.fn(),
      success: vi.fn(),
    },
  };
});

vi.mock('@/lib/notifications', () => ({
  createNotification: vi.fn(async () => ({})),
}));

import AdminGroupsPage from '@/pages/admin/AdminGroupsPage';

describe('AdminGroupsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  });

  it('stores creator metadata when creating a group', async () => {
    render(<MemoryRouter><AdminGroupsPage /></MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: 'Nowa grupa' }));
    fireEvent.change(screen.getByRole('textbox', { name: /Nazwa/ }), { target: { value: 'Nowa grupa' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Opis/ }), { target: { value: 'Opis grupy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Utwórz' }));

    await waitFor(() => {
      expect(mockGetUser).toHaveBeenCalled();
      expect(mockGroupsInsert).toHaveBeenCalledWith(expect.objectContaining({
        name: 'Nowa grupa',
        slug: 'nowa-grupa',
        description: 'Opis grupy',
        is_active: true,
        created_by: 'user-1',
      }));
    });
  }, 10_000);

  it('soft-deactivates groups instead of deleting them', async () => {
    render(<MemoryRouter><AdminGroupsPage /></MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: 'Dezaktywuj grupę' }));

    await waitFor(() => {
      expect(mockGroupsUpdate).toHaveBeenCalled();
      expect(mockGroupsUpdateEq).toHaveBeenCalledWith('id', 'group-1');
      expect(mockGroupsUpdate).toHaveBeenCalledWith(expect.objectContaining({ is_active: false }));
    });
  });
});
