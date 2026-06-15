import type { WidgetLabExportedAsset } from "./widgetlabAssetsApi";

export type WidgetLabSectionTemplatePayload = {
  name: string;
  description: string;
  section_type: string;
  content: Record<string, unknown>;
  source_widgetlab_asset_id: string;
  source_widgetlab_slug: string;
};

export function mapWidgetLabSectionToTemplate(
  exported: WidgetLabExportedAsset,
): WidgetLabSectionTemplatePayload {
  if (exported.type !== "section" || !exported.payload || typeof exported.payload !== "object") {
    throw new Error("Asset nie jest sekcją Web Lab.");
  }

  const payload = exported.payload as Record<string, unknown>;
  const mapping = payload.admincore_mapping as Record<string, unknown> | undefined;

  return {
    name: String(mapping?.template_name ?? exported.name),
    description: exported.description ?? "",
    section_type: String(payload.section_type ?? "hero"),
    content: (payload.content && typeof payload.content === "object")
      ? (payload.content as Record<string, unknown>)
      : {},
    source_widgetlab_asset_id: exported.id,
    source_widgetlab_slug: exported.slug,
  };
}
