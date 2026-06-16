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

export function ThemeColorPreview({ colors }: { colors: Array<{ key: string; value: string }> }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {colors.map((color) => (
        <div key={`${color.key}:${color.value}`} className="flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] text-muted-foreground">
          <span
            className="h-4 w-4 rounded border"
            style={{ backgroundColor: color.value }}
            title={`${color.key}: ${color.value}`}
          />
          <span className="font-mono">{color.key}</span>
        </div>
      ))}
    </div>
  );
}

export function ColorSwatches({ entries }: { entries: [string, string][] }) {
  if (entries.length === 0) {
    return <div className="text-xs text-muted-foreground">Brak kolorów do wyświetlenia.</div>;
  }
  return (
    <div className="grid grid-cols-6 gap-2 sm:grid-cols-8 md:grid-cols-12">
      {entries.map(([k, v]) => (
        <div key={k} className="flex flex-col items-center gap-1" title={`${k}: ${v}`}>
          <div className="h-8 w-8 rounded border" style={{ backgroundColor: v }} />
          <span className="truncate w-full text-center text-[10px] text-muted-foreground">
            {k.replace(/_color$/, "").replace(/^dark_/, "d.")}
          </span>
        </div>
      ))}
    </div>
  );
}

export function KeyValueList({ title, items }: { title: string; items: [string, string][] }) {
  if (items.length === 0) return null;
  return (
    <div className="rounded border p-2">
      <div className="mb-1 text-muted-foreground">{title}</div>
      <div className="space-y-0.5">
        {items.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2">
            <span className="font-mono">{k}</span>
            <span className="truncate text-right">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
