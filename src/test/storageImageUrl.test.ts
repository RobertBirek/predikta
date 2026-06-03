import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string, options?: { transform?: Record<string, unknown> }) => ({
          data: {
            publicUrl: JSON.stringify({ bucket, path, transform: options?.transform ?? null }),
          },
        }),
      }),
    },
  },
  getSupabaseConfig: () => ({
    supabaseUrl: 'https://admincore.example',
    supabasePublishableKey: 'anon',
  }),
}));

import { getStorageImageUrl, getTransformedStorageUrlFromPublicUrl } from '@/lib/storageImageUrl';

describe('storageImageUrl', () => {
  it('builds transformed public URLs from bucket and path', () => {
    const result = getStorageImageUrl('avatars', 'user-1/avatar.webp', {
      width: 64,
      height: 64,
      resize: 'cover',
    });

    expect(result).toBe(JSON.stringify({
      bucket: 'avatars',
      path: 'user-1/avatar.webp',
      transform: { width: 64, height: 64, resize: 'cover' },
    }));
  });

  it('parses full public storage URLs before applying transform', () => {
    const result = getTransformedStorageUrlFromPublicUrl(
      'https://admincore.example/storage/v1/object/public/branding/logo-dark.png?t=123',
      { width: 240, height: 80, resize: 'contain' },
    );

    expect(result).toBe(JSON.stringify({
      bucket: 'branding',
      path: 'logo-dark.png',
      transform: { width: 240, height: 80, resize: 'contain' },
    }));
  });

  it('falls back to original URL when input is not a storage public object', () => {
    const result = getTransformedStorageUrlFromPublicUrl('https://cdn.example.com/logo.png', {
      width: 240,
    });

    expect(result).toBe('https://cdn.example.com/logo.png');
  });
});
