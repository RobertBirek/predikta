import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { notify } from '@/features/shared/helpers/messages';
import { Eye, RotateCcw, Sun, Moon } from "lucide-react";
import type { BrandingRow } from "@/hooks/useBrandingSettings";
import { LIGHT_DEFAULTS, DARK_DEFAULTS } from "@/hooks/useBrandingSettings";
import { ColorField } from "./utils";
import { hexToRgba } from "./helpers";

export default function ColorsTab({
  branding,
  onUpdate,
}: {
  branding: BrandingRow | null;
  onUpdate: (field: string, value: string) => void;
}) {
  return (
    <div className="mt-6 space-y-6">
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
              Object.entries({ ...LIGHT_DEFAULTS, ...DARK_DEFAULTS }).forEach(([k, v]) => onUpdate(k, v));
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
                  <ColorField label="Primary" field="primary_color" defaultVal={LIGHT_DEFAULTS.primary_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Secondary" field="secondary_color" defaultVal={LIGHT_DEFAULTS.secondary_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Tło (background)" field="background_color" defaultVal={LIGHT_DEFAULTS.background_color} branding={branding} onUpdate={onUpdate} />
                </div>
                <div className="grid grid-cols-3 gap-4 mt-4">
                  <ColorField label="Czcionka (foreground)" field="foreground_color" defaultVal={LIGHT_DEFAULTS.foreground_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Obramowanie (border)" field="border_color" defaultVal={LIGHT_DEFAULTS.border_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Opisy" field="sidebar_muted_foreground_color" defaultVal={LIGHT_DEFAULTS.sidebar_muted_foreground_color} branding={branding} onUpdate={onUpdate} />
                </div>
                <div className="grid grid-cols-3 gap-4 mt-4">
                  <ColorField label="Destructive" field="destructive_color" defaultVal={LIGHT_DEFAULTS.destructive_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Muted" field="muted_color" defaultVal={LIGHT_DEFAULTS.muted_color} branding={branding} onUpdate={onUpdate} />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Menu / Sidebar</p>
                <div className="grid grid-cols-3 gap-4">
                  <ColorField label="Tło" field="sidebar_color" defaultVal={LIGHT_DEFAULTS.sidebar_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Tło hover" field="sidebar_hover_color" defaultVal={LIGHT_DEFAULTS.sidebar_hover_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Tło active" field="sidebar_active_color" defaultVal={LIGHT_DEFAULTS.sidebar_active_color} branding={branding} onUpdate={onUpdate} />
                </div>
                <div className="grid grid-cols-3 gap-4 mt-4">
                  <ColorField label="Czcionka" field="sidebar_foreground_color" defaultVal={LIGHT_DEFAULTS.sidebar_foreground_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Czcionka hover" field="sidebar_foreground_hover_color" defaultVal={LIGHT_DEFAULTS.sidebar_foreground_hover_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Czcionka active" field="sidebar_foreground_active_color" defaultVal={LIGHT_DEFAULTS.sidebar_foreground_active_color} branding={branding} onUpdate={onUpdate} />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Wykresy</p>
                <div className="grid grid-cols-5 gap-4">
                  <ColorField label="Wykres 1" field="chart_1_color" defaultVal={LIGHT_DEFAULTS.chart_1_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Wykres 2" field="chart_2_color" defaultVal={LIGHT_DEFAULTS.chart_2_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Wykres 3" field="chart_3_color" defaultVal={LIGHT_DEFAULTS.chart_3_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Wykres 4" field="chart_4_color" defaultVal={LIGHT_DEFAULTS.chart_4_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Wykres 5" field="chart_5_color" defaultVal={LIGHT_DEFAULTS.chart_5_color} branding={branding} onUpdate={onUpdate} />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Cień</p>
                <div className="grid grid-cols-3 gap-4">
                  <ColorField label="Kolor cienia" field="box_shadow_color" defaultVal="#000000" branding={branding} onUpdate={onUpdate} />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="dark" className="mt-4 space-y-6">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Ogólne</p>
                <div className="grid grid-cols-3 gap-4">
                  <ColorField label="Primary" field="dark_primary_color" defaultVal={DARK_DEFAULTS.dark_primary_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Secondary" field="dark_secondary_color" defaultVal={DARK_DEFAULTS.dark_secondary_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Tło (background)" field="dark_background_color" defaultVal={DARK_DEFAULTS.dark_background_color} branding={branding} onUpdate={onUpdate} />
                </div>
                <div className="grid grid-cols-3 gap-4 mt-4">
                  <ColorField label="Czcionka (foreground)" field="dark_foreground_color" defaultVal={DARK_DEFAULTS.dark_foreground_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Obramowanie (border)" field="dark_border_color" defaultVal={DARK_DEFAULTS.dark_border_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Opisy" field="dark_sidebar_muted_foreground_color" defaultVal={DARK_DEFAULTS.dark_sidebar_muted_foreground_color} branding={branding} onUpdate={onUpdate} />
                </div>
                <div className="grid grid-cols-3 gap-4 mt-4">
                  <ColorField label="Destructive" field="dark_destructive_color" defaultVal={DARK_DEFAULTS.dark_destructive_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Muted" field="dark_muted_color" defaultVal={DARK_DEFAULTS.dark_muted_color} branding={branding} onUpdate={onUpdate} />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Menu / Sidebar</p>
                <div className="grid grid-cols-3 gap-4">
                  <ColorField label="Tło" field="dark_sidebar_color" defaultVal={DARK_DEFAULTS.dark_sidebar_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Tło hover" field="dark_sidebar_hover_color" defaultVal={DARK_DEFAULTS.dark_sidebar_hover_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Tło active" field="dark_sidebar_active_color" defaultVal={DARK_DEFAULTS.dark_sidebar_active_color} branding={branding} onUpdate={onUpdate} />
                </div>
                <div className="grid grid-cols-3 gap-4 mt-4">
                  <ColorField label="Czcionka" field="dark_sidebar_foreground_color" defaultVal={DARK_DEFAULTS.dark_sidebar_foreground_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Czcionka hover" field="dark_sidebar_foreground_hover_color" defaultVal={DARK_DEFAULTS.dark_sidebar_foreground_hover_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Czcionka active" field="dark_sidebar_foreground_active_color" defaultVal={DARK_DEFAULTS.dark_sidebar_foreground_active_color} branding={branding} onUpdate={onUpdate} />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Wykresy</p>
                <div className="grid grid-cols-5 gap-4">
                  <ColorField label="Wykres 1" field="dark_chart_1_color" defaultVal={DARK_DEFAULTS.dark_chart_1_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Wykres 2" field="dark_chart_2_color" defaultVal={DARK_DEFAULTS.dark_chart_2_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Wykres 3" field="dark_chart_3_color" defaultVal={DARK_DEFAULTS.dark_chart_3_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Wykres 4" field="dark_chart_4_color" defaultVal={DARK_DEFAULTS.dark_chart_4_color} branding={branding} onUpdate={onUpdate} />
                  <ColorField label="Wykres 5" field="dark_chart_5_color" defaultVal={DARK_DEFAULTS.dark_chart_5_color} branding={branding} onUpdate={onUpdate} />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Cień</p>
                <div className="grid grid-cols-3 gap-4">
                  <ColorField label="Kolor cienia" field="dark_box_shadow_color" defaultVal="#000000" branding={branding} onUpdate={onUpdate} />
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
                onChange={(e) => onUpdate("border_radius", `${e.target.value}rem`)}
                className="flex-1"
              />
              <span className="text-sm font-mono w-16 text-right">{branding?.border_radius || "0.5rem"}</span>
            </div>
            <div className="flex gap-3 items-center">
              {["0rem", "0.25rem", "0.5rem", "0.75rem", "1rem", "1.5rem"].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onUpdate("border_radius", v)}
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
                  onClick={() => onUpdate("box_shadow", preset.value)}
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
                onChange={(e) => onUpdate("box_shadow", e.target.value)}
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
    </div>
  );
}
