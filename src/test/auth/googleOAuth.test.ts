import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { getOAuthProviderMeta } from '@/lib/oauthProviders';

// ── Supabase mock ────────────────────────────────────────────────────────────
const mockFrom = vi.fn();
const mockSignInWithOAuth = vi.fn();
const mockSignInWithPassword = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
    auth: {
      signInWithOAuth: (...args: unknown[]) => mockSignInWithOAuth(...args),
      signInWithPassword: (...args: unknown[]) => mockSignInWithPassword(...args),
      getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
    },
  },
}));

// ── Router mock ──────────────────────────────────────────────────────────────
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => vi.fn(),
    Link: ({ to, children }: { to: string; children: React.ReactNode }) =>
      createElement('a', { href: to }, children),
  };
});

// ── Branding mock ────────────────────────────────────────────────────────────
vi.mock('@/hooks/useBrandingLogo', () => ({
  useBrandingLogo: () => ({ horizontalLogo: null, squareLogo: null, appName: 'Test' }),
}));

// ── Toast mock ───────────────────────────────────────────────────────────────
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
vi.mock('sonner', () => ({
  toast: { error: (...args: unknown[]) => mockToastError(...args), success: (...args: unknown[]) => mockToastSuccess(...args) },
}));

// ── Helpers ──────────────────────────────────────────────────────────────────
function makeProvidersMock(providers: Array<{ provider_name: string; is_enabled: boolean; provider_type: string }>) {
  mockFrom.mockReturnValue({
    select: () => ({
      order: vi.fn().mockResolvedValue({ data: providers, error: null }),
    }),
  });
}

async function renderLoginPage() {
  const { default: LoginPage } = await import('@/pages/LoginPage');
  const result = render(createElement(
    MemoryRouter,
    { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
    createElement(LoginPage),
  ));
  await act(async () => {
    await Promise.resolve();
  });
  return result;
}

// ═════════════════════════════════════════════════════════════════════════════
describe('oauthProviders registry', () => {
  it('T-25: getOAuthProviderMeta zwraca poprawne meta dla google', () => {
    const meta = getOAuthProviderMeta('google');
    expect(meta).toBeDefined();
    expect(meta?.supabaseProvider).toBe('google');
    expect(meta?.label).toBe('Zaloguj przez Google');
    expect(meta?.requiresEnvConfig).toBe(true);
    expect(meta?.providerName).toBe('google');
  });

  it('T-26: getOAuthProviderMeta zwraca undefined dla nieznanego dostawcy', () => {
    expect(getOAuthProviderMeta('unknown')).toBeUndefined();
    expect(getOAuthProviderMeta('')).toBeUndefined();
    expect(getOAuthProviderMeta('github')).toBeUndefined();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe('LoginPage OAuth button', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it('T-27: przycisk Google NIE renderuje się gdy google provider is_enabled=false', async () => {
    makeProvidersMock([{ provider_name: 'google', is_enabled: false, provider_type: 'oauth' }]);
    await renderLoginPage();
    await waitFor(() => {
      expect(screen.queryByText('Zaloguj przez Google')).toBeNull();
    });
  });

  it('T-28: przycisk Google renderuje się gdy google provider is_enabled=true', async () => {
    makeProvidersMock([{ provider_name: 'google', is_enabled: true, provider_type: 'oauth' }]);
    await renderLoginPage();
    await waitFor(() => {
      expect(screen.getByText('Zaloguj przez Google')).toBeTruthy();
    });
  });

  it('T-29: przycisk Google NIE renderuje się gdy lista providerów jest pusta', async () => {
    makeProvidersMock([]);
    await renderLoginPage();
    await waitFor(() => {
      expect(screen.queryByText('Zaloguj przez Google')).toBeNull();
    });
  });

  it('T-30: signInWithOAuth wywołany z poprawnym provider i redirectTo po kliknięciu', async () => {
    makeProvidersMock([{ provider_name: 'google', is_enabled: true, provider_type: 'oauth' }]);
    mockSignInWithOAuth.mockResolvedValue({ data: { provider: 'google', url: null }, error: null });

    await renderLoginPage();
    const button = await screen.findByText('Zaloguj przez Google');
    fireEvent.click(button);

    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: expect.stringContaining('/dashboard') },
    });
  });

  it('T-31: toast.error wywoływany gdy URL zawiera ?error= przy mount', async () => {
    vi.stubGlobal('location', {
      search: '?error=access_denied',
      origin: 'http://localhost',
      href: 'http://localhost/login?error=access_denied',
    });
    makeProvidersMock([]);

    await renderLoginPage();
    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalledTimes(1);
    });
  });
});
