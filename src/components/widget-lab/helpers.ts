import type { WidgetLabAssetType } from "@/lib/widgetlabAssetsApi";

export function assetTypeLabel(type: WidgetLabAssetType | "all") {
  if (type === "all") return "Wszystkie";
  if (type === "widget") return "Widget";
  if (type === "theme") return "Motyw";
  if (type === "font") return "Font";
  if (type === "icon") return "Ikona";
  if (type === "section") return "Sekcja";
  if (type === "page") return "Strona";
  return "Nieznany";
}
