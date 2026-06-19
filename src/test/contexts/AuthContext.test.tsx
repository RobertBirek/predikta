import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/contexts/AuthContext';

const mockGetSession = vi.fn();
const mockMarkProfileLastLogin = vi.fn();
const mockLogAuditEvent = vi.fn();
let authCallback: ((event: string, session: { user?: { id: string } } | null) => void) | undefined;

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: typeof authCallback) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      getSession: (...args: unknown[]) => mockGetSession(...args),
    },
  },
}));

vi.mock('@/lib/profileLastLogin', () => ({
  markProfileLastLogin: (...args: unknown[]) => mockMarkProfileLastLogin(...args),
}));

vi.mock('@/lib/auditLog', () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

describe('AuthProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authCallback = undefined;
  });

  it('calls markProfileLastLogin on SIGNED_IN', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockMarkProfileLastLogin.mockResolvedValue(undefined);
    mockLogAuditEvent.mockResolvedValue(undefined);

    render(<AuthProvider><div /></AuthProvider>);

    await act(async () => {
      authCallback?.('SIGNED_IN', { user: { id: 'user-1' }, access_token: 'token-1' } as never);
      await Promise.resolve();
    });

    expect(mockMarkProfileLastLogin).toHaveBeenCalledTimes(1);
  });

  it('calls markProfileLastLogin again for a later SIGNED_IN without SIGNED_OUT', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockMarkProfileLastLogin.mockResolvedValue(undefined);
    mockLogAuditEvent.mockResolvedValue(undefined);

    render(<AuthProvider><div /></AuthProvider>);

    await act(async () => {
      authCallback?.('SIGNED_IN', { user: { id: 'user-1' }, access_token: 'token-1' } as never);
      authCallback?.('SIGNED_IN', { user: { id: 'user-2' }, access_token: 'token-2' } as never);
      await Promise.resolve();
    });

    expect(mockMarkProfileLastLogin).toHaveBeenCalledTimes(2);
  });

  it('does not call markProfileLastLogin on SIGNED_OUT', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });

    render(<AuthProvider><div /></AuthProvider>);

    await act(async () => {
      authCallback?.('SIGNED_OUT', null);
      await Promise.resolve();
    });

    expect(mockMarkProfileLastLogin).not.toHaveBeenCalled();
  });
});
