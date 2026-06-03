import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { notify } from '@/features/shared/helpers/messages';
import { Loader2, Save, Upload, X, Eye, RotateCcw, Sun, Moon, Monitor, AlertTriangle } from "lucide-react";
import BrandingThemeManager, { type ThemeExtras } from "@/components/admin/BrandingThemeManager";
import { validateImage, type ImageValidationError } from "@/lib/imageValidation";
import { getTransformedStorageUrlFromPublicUrl } from "@/lib/storageImageUrl";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { applyColorVariable, generateForegroundColor, useBranding } from "@/contexts/BrandingContext";
import ColorPicker from "@/components/ColorPicker";
import { SettingsHistoryList } from "@/features/shared/forms/SettingsHistoryList";

function hexToRgba(hex: string, alpha: number): string {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return `rgba(0,0,0,${alpha})`;
  return `rgba(${parseInt(result[1], 16)},${parseInt(result[2], 16)},${parseInt(result[3], 16)},${alpha})`;
}
type BrandingRow = {
  id: string;
  app_name: string;
  app_description: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  background_color: string | null;
  foreground_color: string | null;
  border_color: string | null;
  sidebar_color: string | null;
  dark_primary_color: string | null;
  dark_secondary_color: string | null;
  dark_background_color: string | null;
  dark_foreground_color: string | null;
  dark_border_color: string | null;
  dark_sidebar_color: string | null;
  sidebar_hover_color: string | null;
  sidebar_active_color: string | null;
  sidebar_foreground_color: string | null;
  sidebar_foreground_hover_color: string | null;
  sidebar_foreground_active_color: string | null;
  sidebar_muted_foreground_color: string | null;
  dark_sidebar_hover_color: string | null;
  dark_sidebar_active_color: string | null;
  dark_sidebar_foreground_color: string | null;
  dark_sidebar_foreground_hover_color: string | null;
  dark_sidebar_foreground_active_color: string | null;
  dark_sidebar_muted_foreground_color: string | null;
  destructive_color: string | null;
  dark_destructive_color: string | null;
  muted_color: string | null;
  dark_muted_color: string | null;
  chart_1_color: string | null;
  chart_2_color: string | null;
  chart_3_color: string | null;
  chart_4_color: string | null;
  chart_5_color: string | null;
  dark_chart_1_color: string | null;
  dark_chart_2_color: string | null;
  dark_chart_3_color: string | null;
  dark_chart_4_color: string | null;
  dark_chart_5_color: string | null;
  logo_square_url: string | null;
  logo_horizontal_url: string | null;
  logo_dark_url: string | null;
  logo_dark_square_url: string | null;
  favicon_url: string | null;
  custom_css: string | null;
  border_radius: string | null;
  box_shadow: string | null;
  box_shadow_color: string | null;
  dark_box_shadow_color: string | null;
  default_theme: string;
};

type LogoField = "logo_square_url" | "logo_horizontal_url" | "logo_dark_url" | "logo_dark_square_url" | "favicon_url";

const LIGHT_LOGO_FIELDS: { field: LogoField; label: string; hint: string }[] = [
  { field: "logo_square_url", label: "Logo kwadratowe (1:1)", hint: "Zalecany rozmiar: 512×512 px" },
  { field: "logo_horizontal_url", label: "Logo horyzontalne (3:1)", hint: "Zalecany rozmiar: 600×200 px" },
];

const DARK_LOGO_FIELDS: { field: LogoField; label: string; hint: string }[] = [
  { field: "logo_dark_square_url", label: "Logo kwadratowe dark (1:1)", hint: "Zalecany rozmiar: 512×512 px" },
  { field: "logo_dark_url", label: "Logo horyzontalne dark (3:1)", hint: "Zalecany rozmiar: 600×200 px" },
];

const COMMON_LOGO_FIELDS: { field: LogoField; label: string; hint: string }[] = [
  { field: "favicon_url", label: "Favicon", hint: "Zalecany rozmiar: 32×32 lub 64×64 px" },
];

const LOGO_PREVIEW_TRANSFORMS: Record<LogoField, { width: number; height: number; resize: 'cover' | 'contain' }> = {
  logo_square_url: { width: 128, height: 128, resize: 'contain' },
  logo_horizontal_url: { width: 320, height: 120, resize: 'contain' },
  logo_dark_url: { width: 320, height: 120, resize: 'contain' },
  logo_dark_square_url: { width: 128, height: 128, resize: 'contain' },
  favicon_url: { width: 64, height: 64, resize: 'contain' },
};

function LogoUploadField({
  field,
  label,
  hint,
  value,
  onUploaded,
  onClear,
  onUrlChange,
}: {
  field: LogoField;
  label: string;
  hint: string;
  value: string;
  onUploaded: (url: string) => void;
  onClear: () => void;
  onUrlChange: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const previewUrl = getTransformedStorageUrlFromPublicUrl(value, LOGO_PREVIEW_TRANSFORMS[field]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isFavicon = field === "favicon_url";
    const result = await validateImage(file, {
      maxSizeMB: isFavicon ? 1 : 5,
      minWidth: isFavicon ? 16 : 50,
      minHeight: isFavicon ? 16 : 50,
      maxWidth: 8000,
      maxHeight: 8000,
    });
    if (!result.valid) {
      notify.error((result as ImageValidationError).error);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    setUploading(true);
    const ext = file.name.split(".").pop() || "png";
    const path = `${field}-${Date.now()}.${ext}`;

    const { error } = await supabase.storage.from("branding").upload(path, file, {
      upsert: true,
      cacheControl: "3600",
    });

    if (error) {
      notify.error(`Błąd uploadu: ${error.message}`);
      setUploading(false);
      return;
    }

    const { data: urlData } = supabase.storage.from("branding").getPublicUrl(path);
    onUploaded(urlData.publicUrl);
    setUploading(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <p className="text-xs text-muted-foreground">{hint}</p>

      {value && (
        <div className="relative inline-block rounded-md border border-border bg-muted/30 p-2">
          <img
            src={previewUrl ?? value}
            alt={label}
            className="max-h-20 max-w-[200px] object-contain"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
          />
          <button
            type="button"
            onClick={onClear}
            className="absolute -right-2 -top-2 rounded-full bg-destructive p-0.5 text-destructive-foreground hover:bg-destructive/80"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="flex gap-2">
        <Input
          value={value}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="https://... lub prześlij plik"
          className="flex-1"
        />
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleUpload}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}

function isColorLike(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const s = v.trim();
  return /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s) || /^(hsl|hsla|rgb|rgba)\s*\(/i.test(s);
}

function flatten(obj: unknown, prefix = ""): Array<[string, unknown]> {
  if (!obj || typeof obj !== "object") return [];
  const out: Array<[string, unknown]> = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) out.push(...flatten(v, key));
    else out.push([key, v]);
  }
  return out;
}

function TokenValue({ value }: { value: unknown }) {
  if (isColorLike(value)) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3.5 w-3.5 rounded-sm border border-border/60 shrink-0" style={{ backgroundColor: value }} />
        <code className="text-[11px] font-mono break-all">{value}</code>
      </span>
    );
  }
  const text = value === null || value === undefined
    ? "—"
    : typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : JSON.stringify(value);
  return <code className="text-[11px] font-mono break-all">{text}</code>;
}

function ReadonlyTokenList({ data }: { data: Record<string, unknown> }) {
  const entries = flatten(data);
  if (entries.length === 0) return <p className="text-xs text-muted-foreground italic">Brak danych.</p>;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
      {entries.map(([k, v]) => (
        <div key={k} className="flex items-start gap-2 min-w-0 py-0.5">
          <span className="text-[11px] text-muted-foreground font-mono shrink-0 break-all max-w-[55%]">{k}</span>
          <span className="ml-auto min-w-0 break-all text-right"><TokenValue value={v} /></span>
        </div>
      ))}
    </div>
  );
}

function ReadonlyOverrides({ data }: { data: Record<string, unknown> }) {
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

export default function BrandingSettingsPage() {
  const { refetch: refetchBranding } = useBranding();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [branding, setBranding] = useState<BrandingRow | null>(null);
  const [confirmSave, setConfirmSave] = useState(false);
  const [themeExtras, setThemeExtras] = useState<ThemeExtras | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      const { data } = await supabase.from("branding_settings").select("*").limit(1).single();
      if (data) setBranding(data as unknown as BrandingRow);
      setLoading(false);
    };
    fetchData();
  }, []);

  const handleSave = () => {
    if (!branding) return;
    setConfirmSave(true);
  };

  const executeSave = async () => {
    if (!branding) return;
    setSaving(true);
    const { id, custom_css, ...rest } = branding;
    const { error } = await supabase
      .from("branding_settings")
      .update(rest)
      .eq("id", id);
    setSaving(false);
    setConfirmSave(false);
    if (error) {
      notify.error(error.message);
    } else {
      await refetchBranding();
      notify.success("Branding zapisany");
    }
  };

  const update = (field: string, value: string) =>
    setBranding((b) => (b ? { ...b, [field]: value } : b));

  const applyLiveColors = useCallback(() => {
    if (!branding) return;
    const isDark = document.documentElement.classList.contains("dark");
    const p = isDark ? branding.dark_primary_color : branding.primary_color;
    const s = isDark ? branding.dark_secondary_color : branding.secondary_color;
    const bg = isDark ? branding.dark_background_color : branding.background_color;
    const fg = isDark ? branding.dark_foreground_color : branding.foreground_color;
    const border = isDark ? branding.dark_border_color : branding.border_color;
    const sidebar = isDark ? branding.dark_sidebar_color : branding.sidebar_color;

    if (p) {
      applyColorVariable("--primary", p);
      const pfg = generateForegroundColor(p);
      if (pfg) document.documentElement.style.setProperty("--primary-foreground", pfg);
      applyColorVariable("--ring", p);
      applyColorVariable("--sidebar-primary", p);
    }
    if (s) {
      applyColorVariable("--secondary", s);
      const sfg = generateForegroundColor(s);
      if (sfg) document.documentElement.style.setProperty("--secondary-foreground", sfg);
      applyColorVariable("--accent", s);
      if (sfg) document.documentElement.style.setProperty("--accent-foreground", sfg);
    }
    if (bg) {
      applyColorVariable("--background", bg);
      applyColorVariable("--card", bg);
      applyColorVariable("--popover", bg);
    }
    if (fg) {
      applyColorVariable("--foreground", fg);
      applyColorVariable("--card-foreground", fg);
      applyColorVariable("--popover-foreground", fg);
    }
    if (border) {
      applyColorVariable("--border", border);
      applyColorVariable("--input", border);
    }
    if (sidebar) {
      applyColorVariable("--sidebar-background", sidebar);
    }

    const hover = isDark ? branding.dark_sidebar_hover_color : branding.sidebar_hover_color;
    const active = isDark ? branding.dark_sidebar_active_color : branding.sidebar_active_color;
    const sFg = isDark ? branding.dark_sidebar_foreground_color : branding.sidebar_foreground_color;
    const sFgHover = isDark ? branding.dark_sidebar_foreground_hover_color : branding.sidebar_foreground_hover_color;
    const sFgActive = isDark ? branding.dark_sidebar_foreground_active_color : branding.sidebar_foreground_active_color;
    const sMuted = isDark ? branding.dark_sidebar_muted_foreground_color : branding.sidebar_muted_foreground_color;

    if (hover) applyColorVariable("--sidebar-accent", hover);
    if (active) {
      applyColorVariable("--sidebar-primary", active);
      const afg = generateForegroundColor(active);
      if (afg) document.documentElement.style.setProperty("--sidebar-primary-foreground", afg);
    }
    if (sFg) applyColorVariable("--sidebar-foreground", sFg);
    if (sFgHover) applyColorVariable("--sidebar-accent-foreground", sFgHover);
    if (sFgActive) applyColorVariable("--sidebar-primary-foreground", sFgActive);
    if (sMuted) applyColorVariable("--sidebar-muted-foreground", sMuted);

    const destructive = isDark ? branding.dark_destructive_color : branding.destructive_color;
    if (destructive) {
      applyColorVariable("--destructive", destructive);
      const dfg = generateForegroundColor(destructive);
      if (dfg) document.documentElement.style.setProperty("--destructive-foreground", dfg);
    }
    const muted = isDark ? branding.dark_muted_color : branding.muted_color;
    if (muted) applyColorVariable("--muted", muted);

    for (let i = 1; i <= 5; i++) {
      const chartColor = isDark ? (branding as any)[`dark_chart_${i}_color`] : (branding as any)[`chart_${i}_color`];
      if (chartColor) applyColorVariable(`--chart-${i}`, chartColor);
    }

    if (branding.border_radius) {
      document.documentElement.style.setProperty("--radius", branding.border_radius);
    }
    document.documentElement.style.setProperty("--box-shadow", branding.box_shadow || "none");

    // Status colors z motywu (overrides.global) — tylko podgląd, nie zapisywane do branding_settings
    const globalOverrides = (themeExtras?.overrides?.global ?? {}) as Record<string, unknown>;
    const statusMap: Array<[string, string]> = [
      ['success', '--success'],
      ['warning', '--warning'],
      ['info', '--info'],
      ['overlay', '--overlay'],
    ];
    statusMap.forEach(([key, cssVar]) => {
      const v = globalOverrides[key];
      if (typeof v === 'string' && v) {
        applyColorVariable(cssVar, v);
        if (key !== 'overlay') {
          const fg = generateForegroundColor(v);
          if (fg) document.documentElement.style.setProperty(`${cssVar}-foreground`, fg);
        }
      }
    });
  }, [branding, themeExtras]);

  useEffect(() => {
    applyLiveColors();
  }, [applyLiveColors]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const LIGHT_DEFAULTS = {
    primary_color: "#1e293b",
    secondary_color: "#64748b",
    background_color: "#ffffff",
    foreground_color: "#0a0a0a",
    border_color: "#e2e8f0",
    destructive_color: "#ef4444",
    muted_color: "#f1f5f9",
    sidebar_color: "#f8fafc",
    sidebar_hover_color: "#f1f5f9",
    sidebar_active_color: "#e2e8f0",
    sidebar_foreground_color: "#3f3f46",
    sidebar_foreground_hover_color: "#0f172a",
    sidebar_foreground_active_color: "#0f172a",
    sidebar_muted_foreground_color: "#71717a",
    chart_1_color: "#2563eb",
    chart_2_color: "#16a34a",
    chart_3_color: "#eab308",
    chart_4_color: "#ec4899",
    chart_5_color: "#8b5cf6",
  };

  const DARK_DEFAULTS = {
    dark_primary_color: "#e2e8f0",
    dark_secondary_color: "#1e293b",
    dark_background_color: "#0a0a0a",
    dark_foreground_color: "#f8fafc",
    dark_border_color: "#1e293b",
    dark_destructive_color: "#7f1d1d",
    dark_muted_color: "#1e293b",
    dark_sidebar_color: "#0f172a",
    dark_sidebar_hover_color: "#1e293b",
    dark_sidebar_active_color: "#334155",
    dark_sidebar_foreground_color: "#e4e4e7",
    dark_sidebar_foreground_hover_color: "#f8fafc",
    dark_sidebar_foreground_active_color: "#f8fafc",
    dark_sidebar_muted_foreground_color: "#a1a1aa",
    dark_chart_1_color: "#3b82f6",
    dark_chart_2_color: "#22c55e",
    dark_chart_3_color: "#facc15",
    dark_chart_4_color: "#f472b6",
    dark_chart_5_color: "#a78bfa",
  };

  const ColorField = ({ label, field, defaultVal }: { label: string; field: string; defaultVal: string }) => (
    <div className="space-y-2">
      <Label className="text-xs">{label}</Label>
      <div className="flex gap-2 items-center">
        <ColorPicker
          value={(branding as any)?.[field] || defaultVal}
          onChange={(color) => update(field, color)}
        />
        <Input
          value={(branding as any)?.[field] || ""}
          onChange={(e) => update(field, e.target.value)}
          className="flex-1 h-9 text-xs"
          placeholder={defaultVal}
        />
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general">Ogólne</TabsTrigger>
          <TabsTrigger value="colors">Kolory</TabsTrigger>
          <TabsTrigger value="logos">Logotypy</TabsTrigger>
          <TabsTrigger value="themes">Motywy</TabsTrigger>
          <TabsTrigger value="history">Historia</TabsTrigger>
        </TabsList>

        {/* ── Tab: Ogólne ── */}
        <TabsContent value="general" className="mt-6 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Tożsamość aplikacji</CardTitle>
              <CardDescription>Nazwa i opis widoczne w interfejsie</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Nazwa aplikacji</Label>
                <Input value={branding?.app_name || ""} onChange={(e) => update("app_name", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Opis</Label>
                <Input value={branding?.app_description || ""} onChange={(e) => update("app_description", e.target.value)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Domyślny motyw</CardTitle>
              <CardDescription>Motyw wyświetlany nowym użytkownikom i gościom</CardDescription>
            </CardHeader>
            <CardContent>
              <Select
                value={branding?.default_theme || "system"}
                onValueChange={(v) => update("default_theme", v)}
              >
                <SelectTrigger className="w-[280px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="system">
                    <span className="flex items-center gap-2"><Monitor className="h-4 w-4" /> Systemowy</span>
                  </SelectItem>
                  <SelectItem value="light">
                    <span className="flex items-center gap-2"><Sun className="h-4 w-4" /> Jasny</span>
                  </SelectItem>
                  <SelectItem value="dark">
                    <span className="flex items-center gap-2"><Moon className="h-4 w-4" /> Ciemny</span>
                  </SelectItem>
                </SelectContent>
              </Select>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab: Kolory ── */}
        <TabsContent value="colors" className="mt-6 space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Kolory</CardTitle>
                <CardDescription>Kolory główne aplikacji (format HEX) — zmiany widoczne natychmiast</CardDescription>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => {
                  Object.entries({ ...LIGHT_DEFAULTS, ...DARK_DEFAULTS }).forEach(([k, v]) => update(k, v));
                  notify.info("Kolory zresetowane do wartości domyślnych");
                }}
              >
                <RotateCcw className="mr-2 h-3.5 w-3.5" /> Reset
              </Button>
            </CardHeader>
            <CardContent className="space-y-6">
              <Tabs defaultValue="light">
                <TabsList>
                  <TabsTrigger value="light" className="gap-1.5"><Sun className="h-3.5 w-3.5" /> Light</TabsTrigger>
                  <TabsTrigger value="dark" className="gap-1.5"><Moon className="h-3.5 w-3.5" /> Dark</TabsTrigger>
                </TabsList>

                <TabsContent value="light" className="mt-4 space-y-6">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Ogólne</p>
                    <div className="grid grid-cols-3 gap-4">
                      <ColorField label="Primary" field="primary_color" defaultVal={LIGHT_DEFAULTS.primary_color} />
                      <ColorField label="Secondary" field="secondary_color" defaultVal={LIGHT_DEFAULTS.secondary_color} />
                      <ColorField label="Tło (background)" field="background_color" defaultVal={LIGHT_DEFAULTS.background_color} />
                    </div>
                    <div className="grid grid-cols-3 gap-4 mt-4">
                      <ColorField label="Czcionka (foreground)" field="foreground_color" defaultVal={LIGHT_DEFAULTS.foreground_color} />
                      <ColorField label="Obramowanie (border)" field="border_color" defaultVal={LIGHT_DEFAULTS.border_color} />
                      <ColorField label="Opisy" field="sidebar_muted_foreground_color" defaultVal={LIGHT_DEFAULTS.sidebar_muted_foreground_color} />
                    </div>
                    <div className="grid grid-cols-3 gap-4 mt-4">
                      <ColorField label="Destructive" field="destructive_color" defaultVal={LIGHT_DEFAULTS.destructive_color} />
                      <ColorField label="Muted" field="muted_color" defaultVal={LIGHT_DEFAULTS.muted_color} />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Menu / Sidebar</p>
                    <div className="grid grid-cols-3 gap-4">
                      <ColorField label="Tło" field="sidebar_color" defaultVal={LIGHT_DEFAULTS.sidebar_color} />
                      <ColorField label="Tło hover" field="sidebar_hover_color" defaultVal={LIGHT_DEFAULTS.sidebar_hover_color} />
                      <ColorField label="Tło active" field="sidebar_active_color" defaultVal={LIGHT_DEFAULTS.sidebar_active_color} />
                    </div>
                    <div className="grid grid-cols-3 gap-4 mt-4">
                      <ColorField label="Czcionka" field="sidebar_foreground_color" defaultVal={LIGHT_DEFAULTS.sidebar_foreground_color} />
                      <ColorField label="Czcionka hover" field="sidebar_foreground_hover_color" defaultVal={LIGHT_DEFAULTS.sidebar_foreground_hover_color} />
                      <ColorField label="Czcionka active" field="sidebar_foreground_active_color" defaultVal={LIGHT_DEFAULTS.sidebar_foreground_active_color} />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Wykresy</p>
                    <div className="grid grid-cols-5 gap-4">
                      <ColorField label="Wykres 1" field="chart_1_color" defaultVal={LIGHT_DEFAULTS.chart_1_color} />
                      <ColorField label="Wykres 2" field="chart_2_color" defaultVal={LIGHT_DEFAULTS.chart_2_color} />
                      <ColorField label="Wykres 3" field="chart_3_color" defaultVal={LIGHT_DEFAULTS.chart_3_color} />
                      <ColorField label="Wykres 4" field="chart_4_color" defaultVal={LIGHT_DEFAULTS.chart_4_color} />
                      <ColorField label="Wykres 5" field="chart_5_color" defaultVal={LIGHT_DEFAULTS.chart_5_color} />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Cień</p>
                    <div className="grid grid-cols-3 gap-4">
                      <ColorField label="Kolor cienia" field="box_shadow_color" defaultVal="#000000" />
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="dark" className="mt-4 space-y-6">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Ogólne</p>
                    <div className="grid grid-cols-3 gap-4">
                      <ColorField label="Primary" field="dark_primary_color" defaultVal={DARK_DEFAULTS.dark_primary_color} />
                      <ColorField label="Secondary" field="dark_secondary_color" defaultVal={DARK_DEFAULTS.dark_secondary_color} />
                      <ColorField label="Tło (background)" field="dark_background_color" defaultVal={DARK_DEFAULTS.dark_background_color} />
                    </div>
                    <div className="grid grid-cols-3 gap-4 mt-4">
                      <ColorField label="Czcionka (foreground)" field="dark_foreground_color" defaultVal={DARK_DEFAULTS.dark_foreground_color} />
                      <ColorField label="Obramowanie (border)" field="dark_border_color" defaultVal={DARK_DEFAULTS.dark_border_color} />
                      <ColorField label="Opisy" field="dark_sidebar_muted_foreground_color" defaultVal={DARK_DEFAULTS.dark_sidebar_muted_foreground_color} />
                    </div>
                    <div className="grid grid-cols-3 gap-4 mt-4">
                      <ColorField label="Destructive" field="dark_destructive_color" defaultVal={DARK_DEFAULTS.dark_destructive_color} />
                      <ColorField label="Muted" field="dark_muted_color" defaultVal={DARK_DEFAULTS.dark_muted_color} />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Menu / Sidebar</p>
                    <div className="grid grid-cols-3 gap-4">
                      <ColorField label="Tło" field="dark_sidebar_color" defaultVal={DARK_DEFAULTS.dark_sidebar_color} />
                      <ColorField label="Tło hover" field="dark_sidebar_hover_color" defaultVal={DARK_DEFAULTS.dark_sidebar_hover_color} />
                      <ColorField label="Tło active" field="dark_sidebar_active_color" defaultVal={DARK_DEFAULTS.dark_sidebar_active_color} />
                    </div>
                    <div className="grid grid-cols-3 gap-4 mt-4">
                      <ColorField label="Czcionka" field="dark_sidebar_foreground_color" defaultVal={DARK_DEFAULTS.dark_sidebar_foreground_color} />
                      <ColorField label="Czcionka hover" field="dark_sidebar_foreground_hover_color" defaultVal={DARK_DEFAULTS.dark_sidebar_foreground_hover_color} />
                      <ColorField label="Czcionka active" field="dark_sidebar_foreground_active_color" defaultVal={DARK_DEFAULTS.dark_sidebar_foreground_active_color} />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Wykresy</p>
                    <div className="grid grid-cols-5 gap-4">
                      <ColorField label="Wykres 1" field="dark_chart_1_color" defaultVal={DARK_DEFAULTS.dark_chart_1_color} />
                      <ColorField label="Wykres 2" field="dark_chart_2_color" defaultVal={DARK_DEFAULTS.dark_chart_2_color} />
                      <ColorField label="Wykres 3" field="dark_chart_3_color" defaultVal={DARK_DEFAULTS.dark_chart_3_color} />
                      <ColorField label="Wykres 4" field="dark_chart_4_color" defaultVal={DARK_DEFAULTS.dark_chart_4_color} />
                      <ColorField label="Wykres 5" field="dark_chart_5_color" defaultVal={DARK_DEFAULTS.dark_chart_5_color} />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Cień</p>
                    <div className="grid grid-cols-3 gap-4">
                      <ColorField label="Kolor cienia" field="dark_box_shadow_color" defaultVal="#000000" />
                    </div>
                  </div>
                </TabsContent>
              </Tabs>

              {/* Live Preview */}
              <div className="rounded-lg border border-border p-4 space-y-4">
                <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <Eye className="h-4 w-4" />
                  Podgląd na żywo
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="rounded-lg overflow-hidden border" style={{ backgroundColor: "hsl(var(--sidebar-background))" }}>
                    <div className="p-3 border-b text-xs font-semibold" style={{ color: "hsl(var(--sidebar-foreground))" }}>Menu</div>
                    <div className="p-2 space-y-1">
                      <div className="rounded-md px-3 py-2 text-sm cursor-default" style={{ backgroundColor: "hsl(var(--sidebar-primary))", color: "hsl(var(--sidebar-primary-foreground))" }}>
                        <span className="font-medium">Panel</span>
                        <p className="text-xs mt-0.5 opacity-70">Strona główna</p>
                      </div>
                      <div className="rounded-md px-3 py-2 text-sm cursor-default" style={{ backgroundColor: "hsl(var(--sidebar-accent))", color: "hsl(var(--sidebar-accent-foreground))" }}>
                        <span className="font-medium">Użytkownicy</span>
                        <p className="text-xs mt-0.5" style={{ color: "hsl(var(--sidebar-muted-foreground))" }}>Zarządzanie kontami</p>
                      </div>
                      <div className="rounded-md px-3 py-2 text-sm cursor-default" style={{ color: "hsl(var(--sidebar-foreground))" }}>
                        <span>Grupy</span>
                        <p className="text-xs mt-0.5" style={{ color: "hsl(var(--sidebar-muted-foreground))" }}>Organizacja użytkowników</p>
                      </div>
                      <div className="rounded-md px-3 py-2 text-sm cursor-default" style={{ color: "hsl(var(--sidebar-foreground))" }}>
                        <span>Ustawienia</span>
                        <p className="text-xs mt-0.5" style={{ color: "hsl(var(--sidebar-muted-foreground))" }}>Konfiguracja systemu</p>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-3 items-center">
                      <Button size="sm">Primary</Button>
                      <Button size="sm" variant="secondary">Secondary</Button>
                      <Button size="sm" variant="outline">Outline</Button>
                      <Button size="sm" variant="destructive">Destructive</Button>
                    </div>
                    <div className="flex flex-wrap gap-2 items-center">
                      <Badge>Badge primary</Badge>
                      <Badge variant="secondary">Badge secondary</Badge>
                      <Badge variant="outline">Badge outline</Badge>
                    </div>
                    <div className="rounded-md border p-3 text-sm">
                      <p className="font-medium text-foreground">Przykładowa karta</p>
                      <p className="text-muted-foreground mt-1">Elementy interfejsu z wybranymi kolorami.</p>
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" variant="default">Akcja</Button>
                        <Button size="sm" variant="ghost">Anuluj</Button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Zaokrąglenie rogów</CardTitle>
              <CardDescription>Globalna wartość border-radius dla przycisków, kart, inputów itp.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-center gap-4">
                  <Label className="w-24 shrink-0 text-sm">Radius</Label>
                  <input
                    type="range"
                    min="0"
                    max="1.5"
                    step="0.125"
                    value={parseFloat(branding?.border_radius || "0.5")}
                    onChange={(e) => update("border_radius", `${e.target.value}rem`)}
                    className="flex-1"
                  />
                  <span className="text-sm font-mono w-16 text-right">{branding?.border_radius || "0.5rem"}</span>
                </div>
                <div className="flex gap-3 items-center">
                  {["0rem", "0.25rem", "0.5rem", "0.75rem", "1rem", "1.5rem"].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => update("border_radius", v)}
                      className={`px-3 py-1.5 text-xs border transition-colors ${branding?.border_radius === v ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/80"}`}
                      style={{ borderRadius: v }}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <div className="flex gap-3 items-center mt-4">
                  <Button size="sm">Przycisk</Button>
                  <Button size="sm" variant="outline">Outline</Button>
                  <Input className="max-w-[200px] h-9" placeholder="Przykładowy input" />
                  <Badge>Badge</Badge>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Cienie (box-shadow)</CardTitle>
              <CardDescription>Cień stosowany do kart, popoverów i kontenerów</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  {(() => {
                    const isDark = document.documentElement.classList.contains("dark");
                    const sc = (isDark ? branding?.dark_box_shadow_color : branding?.box_shadow_color) || "#000000";
                    const c1 = hexToRgba(sc, 0.05);
                    const c2 = hexToRgba(sc, 0.1);
                    return [
                      { label: "Brak", value: "none" },
                      { label: "XS", value: `0 1px 2px 0 ${c1}` },
                      { label: "SM", value: `0 1px 3px 0 ${c2}, 0 1px 2px -1px ${c2}` },
                      { label: "MD", value: `0 4px 6px -1px ${c2}, 0 2px 4px -2px ${c2}` },
                      { label: "LG", value: `0 10px 15px -3px ${c2}, 0 4px 6px -4px ${c2}` },
                      { label: "XL", value: `0 20px 25px -5px ${c2}, 0 8px 10px -6px ${c2}` },
                    ];
                  })().map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => update("box_shadow", preset.value)}
                      className={`rounded-lg border p-4 text-center text-xs transition-colors ${branding?.box_shadow === preset.value ? "border-primary bg-primary/5 font-semibold" : "hover:bg-muted/50"}`}
                      style={{ boxShadow: preset.value }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Własna wartość CSS</Label>
                  <Input
                    value={branding?.box_shadow || ""}
                    onChange={(e) => update("box_shadow", e.target.value)}
                    placeholder="np. 0 4px 6px -1px rgba(0,0,0,0.1)"
                    className="text-xs font-mono"
                  />
                </div>
                <div className="flex gap-4 mt-4">
                  <div className="rounded-lg border p-4 flex-1 text-sm" style={{ boxShadow: branding?.box_shadow || "none" }}>
                    <p className="font-medium">Podgląd karty</p>
                    <p className="text-muted-foreground text-xs mt-1">Z wybranym cieniem</p>
                  </div>
                  <div className="rounded-lg border p-4 flex-1 text-sm" style={{ boxShadow: branding?.box_shadow || "none" }}>
                    <p className="font-medium">Druga karta</p>
                    <p className="text-muted-foreground text-xs mt-1">Porównanie efektu</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab: Logotypy ── */}
        <TabsContent value="logos" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Logotypy</CardTitle>
              <CardDescription>Prześlij pliki lub wklej URL-e do logotypów</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <Tabs defaultValue="light">
                <TabsList>
                  <TabsTrigger value="light" className="gap-1.5"><Sun className="h-3.5 w-3.5" /> Light</TabsTrigger>
                  <TabsTrigger value="dark" className="gap-1.5"><Moon className="h-3.5 w-3.5" /> Dark</TabsTrigger>
                </TabsList>
                <TabsContent value="light" className="mt-4 space-y-6">
                  {LIGHT_LOGO_FIELDS.map(({ field, label, hint }) => (
                    <LogoUploadField key={field} field={field} label={label} hint={hint} value={branding?.[field] || ""} onUploaded={(url) => update(field, url)} onClear={() => update(field, "")} onUrlChange={(url) => update(field, url)} />
                  ))}
                </TabsContent>
                <TabsContent value="dark" className="mt-4 space-y-6">
                  {DARK_LOGO_FIELDS.map(({ field, label, hint }) => (
                    <LogoUploadField key={field} field={field} label={label} hint={hint} value={branding?.[field] || ""} onUploaded={(url) => update(field, url)} onClear={() => update(field, "")} onUrlChange={(url) => update(field, url)} />
                  ))}
                </TabsContent>
              </Tabs>

              <div className="border-t pt-6">
                {COMMON_LOGO_FIELDS.map(({ field, label, hint }) => (
                  <LogoUploadField key={field} field={field} label={label} hint={hint} value={branding?.[field] || ""} onUploaded={(url) => update(field, url)} onClear={() => update(field, "")} onUrlChange={(url) => update(field, url)} />
                ))}
              </div>

              <div className="border-t pt-6 space-y-4">
                <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <Eye className="h-4 w-4" />
                  Podgląd logotypów w kontekście
                </div>
                <div className="grid grid-cols-3 gap-4">
                  <div className="rounded-lg border overflow-hidden">
                    <div className="text-xs font-medium text-muted-foreground px-3 py-2 border-b bg-muted/30">Sidebar</div>
                    <div className="p-3 flex items-center gap-2" style={{ backgroundColor: "hsl(var(--sidebar-background))" }}>
                      {branding?.logo_square_url && (
                        <img src={getTransformedStorageUrlFromPublicUrl(branding.logo_square_url, LOGO_PREVIEW_TRANSFORMS.logo_square_url) ?? branding.logo_square_url} alt="Logo" className="h-8 w-8 rounded object-contain" loading="lazy" />
                      )}
                      <span className="text-sm font-semibold" style={{ color: "hsl(var(--sidebar-foreground))" }}>{branding?.app_name || "SaaS Starter"}</span>
                    </div>
                    <div className="p-3 flex items-center gap-2 bg-zinc-900">
                      {branding?.logo_dark_square_url && (
                        <img src={getTransformedStorageUrlFromPublicUrl(branding.logo_dark_square_url, LOGO_PREVIEW_TRANSFORMS.logo_dark_square_url) ?? branding.logo_dark_square_url} alt="Logo dark" className="h-8 w-8 rounded object-contain" loading="lazy" />
                      )}
                      <span className="text-sm font-semibold text-zinc-100">{branding?.app_name || "SaaS Starter"}</span>
                    </div>
                  </div>
                  <div className="rounded-lg border overflow-hidden">
                    <div className="text-xs font-medium text-muted-foreground px-3 py-2 border-b bg-muted/30">Strona logowania</div>
                    <div className="p-4 flex flex-col items-center gap-2 bg-background">
                      {branding?.logo_horizontal_url ? (
                        <img src={getTransformedStorageUrlFromPublicUrl(branding.logo_horizontal_url, LOGO_PREVIEW_TRANSFORMS.logo_horizontal_url) ?? branding.logo_horizontal_url} alt="Logo" className="h-8 object-contain" loading="lazy" />
                      ) : branding?.logo_square_url ? (
                        <img src={getTransformedStorageUrlFromPublicUrl(branding.logo_square_url, LOGO_PREVIEW_TRANSFORMS.logo_square_url) ?? branding.logo_square_url} alt="Logo" className="h-10 w-10 object-contain" loading="lazy" />
                      ) : (
                        <div className="h-10 w-10 rounded bg-primary/10 flex items-center justify-center text-primary font-bold text-lg">S</div>
                      )}
                      <span className="text-xs text-muted-foreground">Zaloguj się do konta</span>
                    </div>
                    <div className="p-4 flex flex-col items-center gap-2 bg-zinc-900">
                      {branding?.logo_dark_url ? (
                        <img src={getTransformedStorageUrlFromPublicUrl(branding.logo_dark_url, LOGO_PREVIEW_TRANSFORMS.logo_dark_url) ?? branding.logo_dark_url} alt="Logo dark" className="h-8 object-contain" loading="lazy" />
                      ) : branding?.logo_dark_square_url ? (
                        <img src={getTransformedStorageUrlFromPublicUrl(branding.logo_dark_square_url, LOGO_PREVIEW_TRANSFORMS.logo_dark_square_url) ?? branding.logo_dark_square_url} alt="Logo dark" className="h-10 w-10 object-contain" loading="lazy" />
                      ) : (
                        <div className="h-10 w-10 rounded bg-white/10 flex items-center justify-center text-white font-bold text-lg">S</div>
                      )}
                      <span className="text-xs text-zinc-400">Zaloguj się do konta</span>
                    </div>
                  </div>
                  <div className="rounded-lg border overflow-hidden">
                    <div className="text-xs font-medium text-muted-foreground px-3 py-2 border-b bg-muted/30">Favicon / Tab</div>
                    <div className="p-4 flex flex-col items-center gap-3">
                      <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-1.5">
                        {branding?.favicon_url ? (
                          <img src={getTransformedStorageUrlFromPublicUrl(branding.favicon_url, LOGO_PREVIEW_TRANSFORMS.favicon_url) ?? branding.favicon_url} alt="Favicon" className="h-4 w-4 object-contain" loading="lazy" />
                        ) : (
                          <div className="h-4 w-4 rounded-sm bg-primary/20" />
                        )}
                        <span className="text-xs truncate max-w-[80px]">{branding?.app_name || "SaaS Starter"}</span>
                        <span className="text-xs text-muted-foreground ml-1">×</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground">Symulacja zakładki przeglądarki</span>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab: Motywy ── */}
        <TabsContent value="themes" className="mt-6 space-y-6">
          <BrandingThemeManager
            branding={branding as unknown as Record<string, string | null>}
            onLoadTheme={(colorData, borderRadius, boxShadow, extras) => {
              setBranding((b) => {
                if (!b) return b;
                const updated = { ...b };
                Object.entries(colorData).forEach(([key, value]) => {
                  (updated as any)[key] = value;
                });
                updated.border_radius = borderRadius;
                updated.box_shadow = boxShadow;
                return updated;
              });
              if (extras) {
                const hasAny =
                  Object.keys(extras.typography).length > 0 ||
                  Object.keys(extras.spacing).length > 0 ||
                  Object.keys(extras.overrides).length > 0;
                setThemeExtras(hasAny ? extras : null);
              } else {
                setThemeExtras(null);
              }
            }}
          />

          {themeExtras && Object.keys(themeExtras.typography).length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Typografia (z motywu)</CardTitle>
                <CardDescription>
                  Dane z zaimportowanego motywu. Edycja niedostępna w MVP — wartości zostaną zachowane w rekordzie motywu.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ReadonlyTokenList data={themeExtras.typography} />
              </CardContent>
            </Card>
          )}

          {themeExtras && Object.keys(themeExtras.spacing).length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Spacing (z motywu)</CardTitle>
                <CardDescription>Skala odstępów z motywu (read-only).</CardDescription>
              </CardHeader>
              <CardContent>
                <ReadonlyTokenList data={themeExtras.spacing} />
              </CardContent>
            </Card>
          )}

          {themeExtras && Object.keys(themeExtras.overrides).length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Component overrides (z motywu)</CardTitle>
                <CardDescription>
                  Status colors, zIndex, motion oraz nadpisania per komponent. Status colors widoczne w podglądzie aplikacji.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ReadonlyOverrides data={themeExtras.overrides} />
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ── Tab: Historia ── */}
        <TabsContent value="history" className="mt-6">
          <SettingsHistoryList
            domain="branding_settings"
            title="Historia zmian brandingu"
            description="Ostatnie modyfikacje kolorów, logotypów i motywu."
          />
        </TabsContent>
      </Tabs>

      <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Zapis brandingu zmieni wygląd aplikacji</p>
            <p className="text-xs mt-0.5 opacity-80">Zmiany kolorów, logotypów i motywu wpłyną na wygląd aplikacji dla wszystkich użytkowników natychmiast po zapisie.</p>
          </div>
        </div>
      </div>

      <Button onClick={handleSave} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Zapisz branding
      </Button>

      <ConfirmDialog
        open={confirmSave}
        onOpenChange={setConfirmSave}
        title="Zapisać zmiany brandingu?"
        description="Zmiany kolorów, logotypów i motywu zostaną zastosowane globalnie dla wszystkich użytkowników."
        confirmLabel="Zapisz branding"
        confirmVariant="default"
        loading={saving}
        onConfirm={executeSave}
      />
    </div>
  );
}
