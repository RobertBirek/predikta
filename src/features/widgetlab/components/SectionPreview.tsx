import { Card } from "@/components/ui/card";

type SectionPreviewProps = {
  payload: Record<string, unknown>;
};

const FIELD_ORDER = ["title", "subtitle", "description", "eyebrow", "ctaLabel", "ctaUrl", "imageUrl", "badge", "items", "stats", "features"];
const FIELD_LABELS: Record<string, string> = {
  title: "Tytuł",
  subtitle: "Podtytuł",
  description: "Opis",
  eyebrow: "Nagłówek",
  ctaLabel: "Etykieta CTA",
  ctaUrl: "URL CTA",
  imageUrl: "Obraz",
  badge: "Odznaka",
  items: "Elementy",
  stats: "Statystyki",
  features: "Funkcje",
};

export default function SectionPreview({ payload }: SectionPreviewProps) {
  const entries = Object.entries(payload)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .sort((a, b) => {
      const ia = FIELD_ORDER.indexOf(a[0]);
      const ib = FIELD_ORDER.indexOf(b[0]);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });

  if (entries.length === 0) {
    return (
      <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
        Brak danych do podglądu
      </div>
    );
  }

  return (
    <div className="rounded-md border bg-card p-4 space-y-3">
      <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Podgląd sekcji</div>
      {entries.map(([key, value]) => (
        <div key={key}>
          <div className="text-[10px] font-medium text-muted-foreground/60 uppercase mb-0.5">
            {FIELD_LABELS[key] || key}
          </div>
          <PreviewValue value={value} />
        </div>
      ))}
    </div>
  );
}

function PreviewValue({ value }: { value: unknown }) {
  if (typeof value === "string") {
    const isUrl = value.startsWith("http") || value.startsWith("/");
    if (isUrl) {
      return <div className="text-sm text-blue-600 truncate">{value}</div>;
    }
    return <div className="text-sm font-medium">{value}</div>;
  }

  if (typeof value === "number") {
    return <div className="text-sm font-medium">{value}</div>;
  }

  if (typeof value === "boolean") {
    return <div className="text-sm">{value ? "✓ Tak" : "✗ Nie"}</div>;
  }

  if (Array.isArray(value)) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {value.slice(0, 6).map((item, i) => {
          if (typeof item === "string") {
            return (
              <span key={i} className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs">
                {item}
              </span>
            );
          }
          if (item && typeof item === "object") {
            const label = (item as Record<string, unknown>).label
              ?? (item as Record<string, unknown>).title
              ?? (item as Record<string, unknown>).name
              ?? `Element ${i + 1}`;
            return (
              <span key={i} className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs">
                {String(label)}
              </span>
            );
          }
          return null;
        })}
        {value.length > 6 && (
          <span className="inline-flex items-center text-xs text-muted-foreground">+{value.length - 6}</span>
        )}
      </div>
    );
  }

  if (value && typeof value === "object") {
    return (
      <Card className="p-2 bg-muted/30">
        <div className="text-xs space-y-1">
          {Object.entries(value as Record<string, unknown>).slice(0, 5).map(([k, v]) => (
            <div key={k}>
              <span className="text-muted-foreground">{k}: </span>
              <span>{typeof v === "string" ? v : JSON.stringify(v).slice(0, 60)}</span>
            </div>
          ))}
        </div>
      </Card>
    );
  }

  return <div className="text-sm text-muted-foreground">{String(value)}</div>;
}
