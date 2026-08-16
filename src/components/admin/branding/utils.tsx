import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import ColorPicker from "@/components/ColorPicker";
import { flatten, isColorLike } from "./helpers";

export function TokenValue({ value }: { value: unknown }) {
  if (isColorLike(value)) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3.5 w-3.5 rounded-sm border border-border/60 shrink-0" style={{ backgroundColor: value }} />
        <code className="text-[11px] font-mono break-all">{value}</code>
      </span>
    );
  }
  const text =
    value === null || value === undefined
      ? "—"
      : typeof value === "string" || typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : JSON.stringify(value);
  return <code className="text-[11px] font-mono break-all">{text}</code>;
}

export function ReadonlyTokenList({ data }: { data: Record<string, unknown> }) {
  const entries = flatten(data);
  if (entries.length === 0) return <p className="text-xs text-muted-foreground italic">Brak danych.</p>;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
      {entries.map(([k, v]) => (
        <div key={k} className="flex items-start gap-2 min-w-0 py-0.5">
          <span className="text-[11px] text-muted-foreground font-mono shrink-0 break-all max-w-[55%]">{k}</span>
          <span className="ml-auto min-w-0 break-all text-right">
            <TokenValue value={v} />
          </span>
        </div>
      ))}
    </div>
  );
}

export function ReadonlyOverrides({ data }: { data: Record<string, unknown> }) {
  const keys = Object.keys(data).sort();
  if (keys.length === 0) return <p className="text-xs text-muted-foreground italic">Brak danych.</p>;
  return (
    <div className="space-y-3">
      {keys.map((compKey) => {
        const compVal = data[compKey];
        if (!compVal || typeof compVal !== "object") return null;
        return (
          <div key={compKey} className="rounded-md border border-border/60 bg-muted/20 p-3">
            <p className="text-[11px] font-mono font-semibold text-muted-foreground uppercase mb-2">{compKey}</p>
            <ReadonlyTokenList data={compVal as Record<string, unknown>} />
          </div>
        );
      })}
    </div>
  );
}

export function ColorField({
  label,
  field,
  defaultVal,
  branding,
  onUpdate,
}: {
  label: string;
  field: string;
  defaultVal: string;
  branding: Record<string, string | null> | null;
  onUpdate: (field: string, value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label className="text-xs">{label}</Label>
      <div className="flex gap-2 items-center">
        <ColorPicker value={branding?.[field] || defaultVal} onChange={(color) => onUpdate(field, color)} />
        <Input
          value={branding?.[field] || ""}
          onChange={(e) => onUpdate(field, e.target.value)}
          className="flex-1 h-9 text-xs"
          placeholder={defaultVal}
        />
      </div>
    </div>
  );
}
