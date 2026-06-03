import { supabase } from '@/integrations/supabase/client';
import { getSupabaseConfig } from '@/integrations/supabase/client';

export type StorageImageTransform = {
  width?: number;
  height?: number;
  resize?: 'cover' | 'contain' | 'fill';
  quality?: number;
  format?: 'origin' | 'webp' | 'avif';
};

function getUrlBase(): string {
  return getSupabaseConfig().supabaseUrl.replace(/\/+$/, '');
}

function createUrlCandidate(input: string, base: string): URL | null {
  try {
    return new URL(input, `${base}/`);
  } catch {
    return null;
  }
}

function parseStorageObjectUrl(publicUrl: string): { bucket: string; path: string } | null {
  const base = getUrlBase();
  const parsed = createUrlCandidate(publicUrl, base);
  if (!parsed) {
    return null;
  }

  const normalizedBase = createUrlCandidate(base, base);
  if (!normalizedBase) {
    return null;
  }

  if (parsed.origin !== normalizedBase.origin) {
    return null;
  }

  const prefix = '/storage/v1/object/public/';
  const pathname = parsed.pathname;

  if (!pathname.startsWith(prefix)) {
    return null;
  }

  const objectPath = pathname.slice(prefix.length);
  const [bucket, ...pathParts] = objectPath.split('/');
  if (!bucket || pathParts.length === 0) {
    return null;
  }

  return {
    bucket,
    path: decodeURIComponent(pathParts.join('/')),
  };
}

export function getStorageImageUrl(
  bucket: string,
  path: string,
  transform?: StorageImageTransform,
): string {
  const { data } = supabase.storage.from(bucket).getPublicUrl(path, transform ? { transform } : undefined);
  return data.publicUrl;
}

export function getTransformedStorageUrlFromPublicUrl(
  publicUrl: string | null | undefined,
  transform?: StorageImageTransform,
): string | null {
  if (!publicUrl) {
    return null;
  }

  if (!transform) {
    return publicUrl;
  }

  const parsed = parseStorageObjectUrl(publicUrl);
  if (!parsed) {
    return publicUrl;
  }

  return getStorageImageUrl(parsed.bucket, parsed.path, transform);
}
