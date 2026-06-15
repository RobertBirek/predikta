import type { WidgetLabExportedAsset } from "./widgetlabAssetsApi";

export type WidgetLabPageTemplatePayload = {
  name: string;
  slug: string;
  description: string;
  sections: Array<Record<string, unknown>>;
  metadata: Record<string, unknown>;
  source_widgetlab_asset_id: string;
  source_widgetlab_slug: string;
};

export function mapWidgetLabPageToTemplate(
  exported: WidgetLabExportedAsset,
): WidgetLabPageTemplatePayload {
  if (exported.type !== "page" || !exported.payload || typeof exported.payload !== "object") {
    throw new Error("Asset nie jest stroną Web Lab.");
  }

  const payload = exported.payload as Record<string, unknown>;
  const sections = Array.isArray(payload.sections) ? payload.sections : [];
  const pageMeta = (payload.page_meta && typeof payload.page_meta === "object")
    ? payload.page_meta as Record<string, unknown>
    : {};

  return {
    name: String(pageMeta.template_name ?? exported.name),
    slug: String(pageMeta.slug ?? exported.slug),
    description: exported.description ?? "",
    sections: sections as Array<Record<string, unknown>>,
    metadata: pageMeta,
    source_widgetlab_asset_id: exported.id,
    source_widgetlab_slug: exported.slug,
  };
}
