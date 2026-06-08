import { useEffect, useMemo, useState } from "react";
import { Boxes, ClipboardCopy, Code2, FileJson, Loader2, Palette, Search, Star } from "lucide-react";
import { notify } from "@/features/shared/helpers/messages";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  exportedAssetToTheme,
  listImportedWidgetLabAssets,
  type ImportedWidgetLabAsset,
  type WidgetLabAssetType,
  type WidgetLabExportedAsset,
} from "@/lib/widgetlabAssetsApi";
import { setDefaultBrandingTheme } from "@/lib/brandingThemesApi";
import { importWidgetLabTheme } from "@/lib/widgetlabThemeApi";
import { defaultTargetMode } from "@/lib/widgetlabThemeMapper";

const PAGE_SIZE = 24;

export default function WidgetLabLibraryPage() {
  const [items, setItems] = useState<ImportedWidgetLabAsset[]>([]);
  const [assetType, setAssetType] = useState<WidgetLabAssetType | "all">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [applyingThemeId, setApplyingThemeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ImportedWidgetLabAsset | null>(null);

  async function load(pageToLoad = page) {
    setLoading(true);
    setError(null);
    try {
      const result = await listImportedWidgetLabAssets({
        asset_type: assetType === "all" ? undefined : assetType,
        search,
        limit: PAGE_SIZE,
        offset: pageToLoad * PAGE_SIZE,
      });
      setItems(result.items);
      setTotal(result.total);
      setPage(Math.floor(result.offset / result.limit));
    } catch (e) {
      const message = (e as Error).message;
      setError(message);
      notify.error("Nie udało się pobrać biblioteki UI", { description: message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetType]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);
  const selectedPayload = useMemo(
    () => selected ? JSON.stringify(selected.payload_json ?? {}, null, 2) : "",
    [selected],
  );

  function go(nextPage: number) {
    const safe = Math.min(Math.max(nextPage, 0), pageCount - 1);
    void load(safe);
  }

  function handleSearch() {
    void load(0);
  }

  async function copyText(label: string, text: string | null | undefined) {
    const value = text?.trim();
    if (!value) {
      notify.error("Brak danych do skopiowania");
      return;
    }
    await navigator.clipboard.writeText(value);
    notify.success("Skopiowano", { description: label });
  }

  async function applyTheme(item: ImportedWidgetLabAsset) {
    if (item.source_type !== "theme") return;
    setApplyingThemeId(item.id);
    try {
      const exported = importedThemeToExportedAsset(item);
      const theme = exportedAssetToTheme(exported);
      if (!theme) throw new Error("Snapshot nie zawiera prawidłowego motywu WidgetLab.");
      const result = await importWidgetLabTheme(theme, defaultTargetMode(theme));
      await setDefaultBrandingTheme(result.id);
      notify.success(`Ustawiono motyw "${result.name}" jako domyślny`, {
        description: "Utworzono wpis w motywach brandingu na podstawie lokalnego snapshotu.",
      });
    } catch (e) {
      notify.error("Nie udało się zastosować motywu", { description: (e as Error).message });
    } finally {
      setApplyingThemeId(null);
    }
  }

  const widgetCode = selected?.source_type === "widget"
    ? stringFromPayload(selected.payload_json, "component_code")
    : "";
  const usageCode = selected?.source_type === "widget"
    ? stringFromPayload(selected.payload_json, "usage_code")
    : "";
  const selectedThemeColors = selected?.source_type === "theme" ? themePreviewColors(selected) : [];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Boxes className="h-5 w-5" />
                Biblioteka UI z WidgetLab
              </CardTitle>
              <CardDescription>
                Lokalne snapshoty zaimportowanych widgetów, motywów, fontów i ikon. Kod traktuj jako wzorzec do kopiowania,
                nie jako runtime plugin.
              </CardDescription>
            </div>
            <Button type="button" variant="outline" onClick={() => load(page)} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Odśwież
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSearch();
                }}
                className="pl-9"
                placeholder="Szukaj po nazwie, slugu lub opisie"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {(["all", "widget", "theme", "font", "icon"] as const).map((type) => (
                <Button
                  key={type}
                  type="button"
                  variant={assetType === type ? "default" : "outline"}
                  size="sm"
                  onClick={() => setAssetType(type)}
                >
                  {assetTypeLabel(type)}
                </Button>
              ))}
              <Button type="button" size="sm" variant="secondary" onClick={handleSearch}>
                Szukaj
              </Button>
            </div>
          </div>

          <Paginator
            total={total}
            from={from}
            to={to}
            page={page}
            pageCount={pageCount}
            loading={loading}
            onPrev={() => go(page - 1)}
            onNext={() => go(page + 1)}
          />

          {error && (
            <Alert variant="destructive">
              <AlertTitle>Nie udało się załadować biblioteki</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {loading && items.length === 0 ? (
            <div className="rounded-md border p-6 text-sm text-muted-foreground">Ładowanie biblioteki UI...</div>
          ) : items.length === 0 ? (
            <div className="rounded-md border p-6 text-sm text-muted-foreground">
              Brak zaimportowanych assetów. Zaimportuj pierwszy element z katalogu WidgetLab.
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelected(item)}
                  className="rounded-md border p-4 text-left transition-colors hover:bg-accent"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{assetTypeLabel(item.source_type)}</Badge>
                    {item.status && <Badge variant="secondary">{item.status}</Badge>}
                    {item.category && <span className="text-xs text-muted-foreground">{item.category}</span>}
                  </div>
                  <div className="mt-3 space-y-1">
                    <div className="font-medium">{item.name}</div>
                    <div className="text-xs text-muted-foreground">slug: {item.source_slug}</div>
                    {item.description && (
                      <p className="line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
                    )}
                  </div>
                  {item.source_type === "theme" && (
                    <ThemeColorPreview colors={themePreviewColors(item)} />
                  )}
                  <div className="mt-3 text-xs text-muted-foreground">
                    Import: {formatDate(item.imported_at)}
                  </div>
                </button>
              ))}
            </div>
          )}

          {total > PAGE_SIZE && (
            <Paginator
              total={total}
              from={from}
              to={to}
              page={page}
              pageCount={pageCount}
              loading={loading}
              onPrev={() => go(page - 1)}
              onNext={() => go(page + 1)}
            />
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>{selected?.name ?? "Asset WidgetLab"}</DialogTitle>
            <DialogDescription>
              {selected ? `${assetTypeLabel(selected.source_type)} / ${selected.source_slug}` : ""}
            </DialogDescription>
          </DialogHeader>

          {selected && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => copyText("Pełny JSON assetu", selectedPayload)}
                >
                  <FileJson className="mr-2 h-4 w-4" />
                  Kopiuj JSON
                </Button>
                {selected.source_type === "widget" && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => copyText("Kod komponentu", widgetCode)}
                    >
                      <Code2 className="mr-2 h-4 w-4" />
                      Kopiuj component_code
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => copyText("Usage snippet", usageCode)}
                    >
                      <ClipboardCopy className="mr-2 h-4 w-4" />
                      Kopiuj usage_code
                    </Button>
                  </>
                )}
                {selected.source_type === "theme" && (
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    onClick={() => applyTheme(selected)}
                    disabled={applyingThemeId === selected.id}
                  >
                    {applyingThemeId === selected.id ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Star className="mr-2 h-4 w-4" />
                    )}
                    Zastosuj jako domyślny
                  </Button>
                )}
              </div>

              {selected.source_type === "theme" && selectedThemeColors.length > 0 && (
                <div className="rounded-md border p-3">
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                    <Palette className="h-4 w-4 text-muted-foreground" />
                    Podstawowe kolory motywu
                  </div>
                  <ThemeColorPreview colors={selectedThemeColors} />
                </div>
              )}

              <ScrollArea className="h-[520px] rounded-md border bg-muted/30">
                <pre className="p-4 text-xs leading-relaxed">
                  <code>{selectedPayload}</code>
                </pre>
              </ScrollArea>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Paginator({
  total,
  from,
  to,
  page,
  pageCount,
  loading,
  onPrev,
  onNext,
}: {
  total: number;
  from: number;
  to: number;
  page: number;
  pageCount: number;
  loading: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <span>{total > 0 ? `Wyniki ${from}-${to} z ${total}` : "Brak wyników"}</span>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onPrev} disabled={loading || page <= 0}>
          Poprzednia
        </Button>
        <span>Strona {Math.min(page + 1, pageCount)} / {pageCount}</span>
        <Button type="button" variant="outline" size="sm" onClick={onNext} disabled={loading || page >= pageCount - 1}>
          Następna
        </Button>
      </div>
    </div>
  );
}

function assetTypeLabel(type: WidgetLabAssetType | "all") {
  if (type === "all") return "Wszystkie";
  if (type === "widget") return "Widget";
  if (type === "theme") return "Motyw";
  if (type === "font") return "Font";
  return "Ikona";
}

function importedThemeToExportedAsset(item: ImportedWidgetLabAsset): WidgetLabExportedAsset {
  return {
    id: item.source_id,
    type: "theme",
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

function themePreviewColors(item: ImportedWidgetLabAsset): Array<{ key: string; value: string }> {
  const metadataColors = item.metadata_json?.preview_colors;
  if (Array.isArray(metadataColors)) {
    return metadataColors
      .filter((entry): entry is { key: string; value: string } => {
        if (!entry || typeof entry !== "object") return false;
        const value = entry as Record<string, unknown>;
        return typeof value.key === "string" && isColor(value.value);
      })
      .slice(0, 8);
  }

  const tokens = item.payload_json.tokens;
  if (!tokens || typeof tokens !== "object" || Array.isArray(tokens)) return [];
  const colors = (tokens as Record<string, unknown>).colors;
  if (!colors || typeof colors !== "object" || Array.isArray(colors)) return [];

  return ["primary", "secondary", "background", "foreground", "muted", "accent", "border", "destructive"]
    .flatMap((key) => {
      const value = (colors as Record<string, unknown>)[key];
      return isColor(value) ? [{ key, value }] : [];
    });
}

function isColor(value: unknown): value is string {
  return typeof value === "string" && (
    /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim()) ||
    /^(hsl|hsla|rgb|rgba)\s*\(/i.test(value.trim())
  );
}

function ThemeColorPreview({ colors }: { colors: Array<{ key: string; value: string }> }) {
  if (colors.length === 0) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {colors.map((color) => (
        <div
          key={`${color.key}:${color.value}`}
          className="flex items-center gap-1 rounded border bg-background px-1.5 py-1 text-[10px] text-muted-foreground"
        >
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

function stringFromPayload(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  return typeof value === "string" ? value : "";
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "brak daty";
  return new Intl.DateTimeFormat("pl-PL", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
