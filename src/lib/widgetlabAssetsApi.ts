import { supabase } from "@/integrations/supabase/client";
import type { WidgetLabTheme } from "./widgetlabThemeMapper";

export type WidgetLabAssetType = "widget" | "theme" | "font" | "icon" | "section" | "page";

export interface WidgetLabCatalogItem {
  id: string;
  type: WidgetLabAssetType;
  slug: string;
  name: string;
  description?: string;
  status?: string | null;
  category?: string | null;
  tags?: string[];
  updated_at?: string | null;
  metadata?: Record<string, unknown> & {
    preview_colors?: Array<{ key: string; value: string }>;
  };
  imported?: boolean;
  imported_at?: string | null;
  has_update?: boolean;
}

export interface ImportedWidgetLabAsset {
  id: string;
  source: string;
  source_type: WidgetLabAssetType;
  source_id: string;
  source_slug: string;
  name: string;
  description?: string;
  status?: string | null;
  category?: string | null;
  tags?: string[];
  payload_json: Record<string, unknown>;
  metadata_json?: Record<string, unknown>;
  source_updated_at?: string | null;
  imported_at: string;
  updated_at?: string;
}

export interface ImportedWidgetLabAssetsPage {
  items: ImportedWidgetLabAsset[];
  total: number;
  limit: number;
  offset: number;
}

export interface WidgetLabExportedAsset {
  id: string;
  type: WidgetLabAssetType;
  slug: string;
  name: string;
  description?: string;
  status?: string | null;
  category?: string | null;
  tags?: string[];
  updated_at?: string | null;
  metadata?: Record<string, unknown>;
  payload?: Record<string, unknown>;
}

export interface WidgetLabCatalogPage {
  items: WidgetLabCatalogItem[];
  total: number;
  limit: number;
  offset: number;
}

type FunctionPayload = { code?: string; error?: string; message?: string };

async function extractFunctionErrorPayload(error: unknown): Promise<FunctionPayload | null> {
  const err = error as { context?: { json?: () => Promise<unknown>; text?: () => Promise<string> } };
  const context = err?.context;
  if (!context) return null;

  if (typeof context.json === "function") {
    try {
      const payload = await context.json();
      if (payload && typeof payload === "object") return payload as FunctionPayload;
    } catch {
      // Ignore malformed error payloads.
    }
  }

  if (typeof context.text === "function") {
    try {
      const text = await context.text();
      return text ? JSON.parse(text) as FunctionPayload : null;
    } catch {
      // Ignore malformed error payloads.
    }
  }

  return null;
}

async function invokeWidgetLabAssets<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke("widgetlab-assets", {
    body: { action, ...payload },
  });

  if (error) {
    const functionPayload = await extractFunctionErrorPayload(error);
    throw new Error(
      functionPayload?.error ||
      functionPayload?.message ||
      (error as { message?: string })?.message ||
      "Nie udało się wykonać operacji WidgetLab",
    );
  }

  if (data?.error) throw new Error(String(data.error));
  return data as T;
}

export async function healthcheckWidgetLabAssets(): Promise<{ ok: boolean; configured: boolean; error?: string }> {
  return invokeWidgetLabAssets("healthcheck");
}

export async function listWidgetLabAssets(input: {
  asset_type?: WidgetLabAssetType;
  search?: string;
} = {}): Promise<WidgetLabCatalogItem[]> {
  const data = await listWidgetLabAssetsPage(input);
  return data.items ?? [];
}

export async function listWidgetLabAssetsPage(input: {
  asset_type?: WidgetLabAssetType;
  search?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<WidgetLabCatalogPage> {
  const data = await invokeWidgetLabAssets<WidgetLabCatalogPage>("catalog", input);
  return {
    items: data.items ?? [],
    total: data.total ?? data.items?.length ?? 0,
    limit: data.limit ?? input.limit ?? 20,
    offset: data.offset ?? input.offset ?? 0,
  };
}

export async function importWidgetLabAsset(input: {
  asset_type: WidgetLabAssetType;
  source_id: string;
}): Promise<{ asset: ImportedWidgetLabAsset; exported: WidgetLabExportedAsset }> {
  return invokeWidgetLabAssets("import_asset", input);
}

export async function listImportedWidgetLabAssets(input: {
  asset_type?: WidgetLabAssetType;
  search?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<ImportedWidgetLabAssetsPage> {
  const data = await invokeWidgetLabAssets<ImportedWidgetLabAssetsPage>("list_imported_assets", input);
  return {
    items: data.items ?? [],
    total: data.total ?? data.items?.length ?? 0,
    limit: data.limit ?? input.limit ?? 50,
    offset: data.offset ?? input.offset ?? 0,
  };
}

export function importedSectionToExportedAsset(item: ImportedWidgetLabAsset): WidgetLabExportedAsset {
  return {
    id: item.source_id,
    type: "section",
    slug: item.source_slug,
    name: item.name,
    description: item.description,
    status: item.status,
    category: item.category,
    tags: item.tags,
    updated_at: item.source_updated_at,
    metadata: item.metadata_json,
    payload: item.payload_json,
  };
}

export function exportedAssetToTheme(exported: WidgetLabExportedAsset): WidgetLabTheme | null {
  if (exported.type !== "theme" || !exported.payload || typeof exported.payload !== "object") return null;
  const payload = exported.payload as Record<string, unknown>;
  return {
    schema_version: "1.1",
    name: String(payload.name ?? exported.name),
    slug: String(payload.slug ?? exported.slug),
    description: typeof payload.description === "string" ? payload.description : exported.description ?? "",
    theme_type: (payload.theme_type === "dark" || payload.theme_type === "custom" || payload.theme_type === "paired")
      ? payload.theme_type
      : "light",
    source_type: "widgetlab",
    tokens: (payload.tokens && typeof payload.tokens === "object" && !Array.isArray(payload.tokens))
      ? payload.tokens as WidgetLabTheme["tokens"]
      : { colors: { primary: "#000000", background: "#ffffff" } },
    custom_css: typeof payload.custom_css === "string" ? payload.custom_css : undefined,
  };
}
