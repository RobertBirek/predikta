import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

const mockUseProfile = vi.fn();
const mockUseAuth = vi.fn();
const mockUseUserRole = vi.fn();
const mockSetTheme = vi.fn();

vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => mockUseProfile(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/hooks/useUserRole', () => ({
  useUserRole: () => mockUseUserRole(),
}));

vi.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: 'system', setTheme: mockSetTheme }),
}));

vi.mock('@/components/MfaSetupCard', () => ({
  default: () => <div data-testid="mfa-card" />,
}));

vi.mock('@/components/ApiKeysPanel', () => ({
  default: () => <div data-testid="api-keys-panel" />,
}));

vi.mock('@/components/ui/tabs', () => ({
  Tabs: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TabsList: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
  TabsContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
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

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { updateUser: vi.fn(), signOut: vi.fn() },
    storage: {
      from: () => ({
        upload: vi.fn(),
        getPublicUrl: vi.fn(() => ({ data: { publicUrl: '' } })),
      }),
    },
  },
}));

vi.mock('@/lib/storageImageUrl', () => ({
  getTransformedStorageUrlFromPublicUrl: (url: string | null) => url,
}));

vi.mock('@/components/AvatarCropDialog', () => ({
  default: () => null,
}));

import ProfilePage from '@/pages/ProfilePage';

describe('ProfilePage locale preference', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseAuth.mockReturnValue({
      user: { id: 'user-1', email: 'jan@example.com' },
    });
    mockUseUserRole.mockReturnValue({ roles: ['user'] });
    mockUseProfile.mockReturnValue({
      loading: false,
      profile: {
        id: 'profile-1',
        user_id: 'user-1',
        first_name: 'Jan',
        last_name: 'Kowalski',
        avatar_url: '',
        phone: '',
        address: '',
        address_line_1: '',
        address_line_2: '',
        city: '',
        postal_code: '',
        country: '',
        company_name: '',
        tax_id: '',
        billing_address: '',
        billing_city: '',
        billing_postal_code: '',
        billing_country: '',
        theme_preference: 'system',
        account_status: 'active',
        onboarding_completed: false,
        last_login_at: null,
      },
      updateProfile: vi.fn().mockResolvedValue({ error: null }),
      refetch: vi.fn(),
    });
  });

  it('updates profile locale from preferences tab', async () => {
    render(<MemoryRouter><ProfilePage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('combobox', { name: 'Język interfejsu' }));
    fireEvent.click(screen.getByText('English'));

    await waitFor(() => {
      expect(mockUseProfile().updateProfile).toHaveBeenCalledWith({ locale: 'en' });
    });
  });

  it('updates split address fields from the profile form', async () => {
    render(<MemoryRouter><ProfilePage /></MemoryRouter>);

    fireEvent.change(screen.getByLabelText('Adres, linia 1'), { target: { value: 'ul. Kwiatowa 10' } });
    fireEvent.change(screen.getByLabelText('Adres, linia 2'), { target: { value: 'm. 4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz dane' }));

    await waitFor(() => {
      expect(mockUseProfile().updateProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          address_line_1: 'ul. Kwiatowa 10',
          address_line_2: 'm. 4',
        }),
      );
    });
  });
});
