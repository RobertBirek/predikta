import { supabase } from '@/integrations/supabase/client';

type JsonObj = Record<string, unknown>;

export type BrandingThemeRecord = {
  id: string;
  name: string;
  description: string;
  tokens_json: Record<string, string | null>;
  typography_json: JsonObj | null;
  spacing_json: JsonObj | null;
  overrides_json: JsonObj | null;
  source: string | null;
  source_meta: JsonObj | null;
  border_radius: string;
  box_shadow: string;
  is_default: boolean;
  created_at: string;
};

type FunctionPayload = { code?: string; error?: string; message?: string };

async function extractFunctionErrorPayload(error: unknown): Promise<FunctionPayload | null> {
  const err = error as { context?: { json?: () => Promise<unknown>; text?: () => Promise<string> } };
  const context = err?.context;
  if (!context) return null;

  if (typeof context.json === 'function') {
    try {
      const payload = await context.json();
      if (payload && typeof payload === 'object') {
        return payload as FunctionPayload;
      }
    } catch {
      // Ignore malformed error payloads.
    }
  }

  if (typeof context.text === 'function') {
    try {
      const text = await context.text();
      return text ? (JSON.parse(text) as FunctionPayload) : null;
    } catch {
      // Ignore malformed error payloads.
    }
  }

  return null;
}

async function invokeBrandingThemes<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('branding-themes', {
    body: { action, ...payload },
  });

  if (error) {
    const functionPayload = await extractFunctionErrorPayload(error);
    throw new Error(
      functionPayload?.error ||
      functionPayload?.message ||
      (error as { message?: string })?.message ||
      'Nie udało się wykonać operacji na motywach brandingu',
    );
  }

  if (data?.error) {
    throw new Error(String(data.error));
  }

  return data as T;
}

export async function listBrandingThemes(): Promise<BrandingThemeRecord[]> {
  const data = await invokeBrandingThemes<{ themes: BrandingThemeRecord[] }>('list_themes');
  return data.themes ?? [];
}

export async function saveBrandingTheme(input: {
  id?: string;
  name: string;
  description: string;
  tokens_json: Record<string, string | null>;
  border_radius: string;
  box_shadow: string;
  typography_json?: JsonObj | null;
  spacing_json?: JsonObj | null;
  overrides_json?: JsonObj | null;
}): Promise<BrandingThemeRecord> {
  const data = await invokeBrandingThemes<{ theme: BrandingThemeRecord }>('save_theme', input);
  return data.theme;
}

export async function deleteBrandingTheme(themeId: string): Promise<void> {
  await invokeBrandingThemes('delete_theme', { id: themeId });
}

export async function setDefaultBrandingTheme(themeId: string): Promise<BrandingThemeRecord> {
  const data = await invokeBrandingThemes<{ theme: BrandingThemeRecord }>('set_default_theme', { id: themeId });
  return data.theme;
}
