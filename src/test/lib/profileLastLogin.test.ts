import { describe, expect, it, vi } from 'vitest';

const mockRpc = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

describe('markProfileLastLogin', () => {
  it('calls the profile login RPC', async () => {
    const { markProfileLastLogin } = await import('@/lib/profileLastLogin');
    mockRpc.mockResolvedValue({ error: null });

    await markProfileLastLogin();

    expect(mockRpc).toHaveBeenCalledWith('mark_profile_last_login');
  });
});
