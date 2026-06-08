import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Boxes, FileJson, Loader2, Upload, AlertCircle, CheckCircle2, Type, Ruler, Component, Download, RefreshCw, Search } from "lucide-react";
import { notify } from '@/features/shared/helpers/messages';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import {
  exportedAssetToTheme,
  importWidgetLabAsset,
  listWidgetLabAssetsPage,
  type WidgetLabAssetType,
  type WidgetLabCatalogItem,
} from "@/lib/widgetlabAssetsApi";

import {
  parseWidgetLabJson,
  mapWidgetLabToBrandingTheme,
  defaultTargetMode,
  isPairedTheme,
  type WidgetLabTheme,
  type ImportTargetMode,
  type MapResult,
} from "@/lib/widgetlabThemeMapper";
import { importWidgetLabTheme } from "@/lib/widgetlabThemeApi";

const MAX_FILE_BYTES = 100 * 1024; // 100 KB
const CATALOG_PAGE_SIZE = 20;

export default function WidgetLabSettingsPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [catalog, setCatalog] = useState<WidgetLabCatalogItem[]>([]);
  const [catalogType, setCatalogType] = useState<WidgetLabAssetType | "all">("all");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogPage, setCatalogPage] = useState(0);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [importingAssetKey, setImportingAssetKey] = useState<string | null>(null);
  const [rawJson, setRawJson] = useState("");
  const [parsed, setParsed] = useState<WidgetLabTheme | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [target, setTarget] = useState<ImportTargetMode>("light");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isPaired = parsed ? isPairedTheme(parsed) : false;

  async function loadCatalog(page = catalogPage) {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const result = await listWidgetLabAssetsPage({
        asset_type: catalogType === "all" ? undefined : catalogType,
        search: catalogSearch,
        limit: CATALOG_PAGE_SIZE,
        offset: page * CATALOG_PAGE_SIZE,
      });
      setCatalog(result.items);
      setCatalogTotal(result.total);
      setCatalogPage(Math.floor(result.offset / result.limit));
    } catch (e) {
      const message = (e as Error).message;
      setCatalogError(message);
      notify.error("Nie udało się pobrać katalogu WidgetLab", { description: message });
    } finally {
      setCatalogLoading(false);
    }
  }

  useEffect(() => {
    void loadCatalog(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogType]);

  const catalogPageCount = Math.max(1, Math.ceil(catalogTotal / CATALOG_PAGE_SIZE));
  const catalogFrom = catalogTotal === 0 ? 0 : catalogPage * CATALOG_PAGE_SIZE + 1;
  const catalogTo = Math.min(catalogTotal, (catalogPage + 1) * CATALOG_PAGE_SIZE);

  function handleSearchCatalog() {
    void loadCatalog(0);
  }

  function goToCatalogPage(nextPage: number) {
    const safePage = Math.min(Math.max(nextPage, 0), catalogPageCount - 1);
    void loadCatalog(safePage);
  }

  async function handleCatalogImport(item: WidgetLabCatalogItem) {
    const key = `${item.type}:${item.id}`;
    setImportingAssetKey(key);
    try {
      const result = await importWidgetLabAsset({ asset_type: item.type, source_id: item.id });
      if (item.type === "theme") {
        const theme = exportedAssetToTheme(result.exported);
        if (!theme) throw new Error("WidgetLab nie zwrócił prawidłowego motywu.");
        await importWidgetLabTheme(theme, defaultTargetMode(theme));
        notify.success(`Zaimportowano motyw "${item.name}"`, {
          description: "Zapisano snapshot assetu i utworzono motyw brandingu.",
        });
      } else {
        notify.success(`Zaimportowano asset "${item.name}"`, {
          description: "Zapisano lokalny snapshot z WidgetLab.",
        });
      }
      await loadCatalog(catalogPage);
    } catch (e) {
      notify.error("Import assetu nie powiódł się", { description: (e as Error).message });
    } finally {
      setImportingAssetKey(null);
    }
  }

  const preview: MapResult | null = useMemo(() => {
    if (!parsed) return null;
    return mapWidgetLabToBrandingTheme(parsed, target);
  }, [parsed, target]);

  function handleParse(text: string) {
    setRawJson(text);
    if (!text.trim()) {
      setParsed(null);
      setParseError(null);
      return;
    }
    if (text.length > MAX_FILE_BYTES) {
      setParsed(null);
      setParseError(`Plik przekracza limit ${Math.round(MAX_FILE_BYTES / 1024)} KB`);
      return;
    }
    const result = parseWidgetLabJson(text);
    if (!result.ok) {
      setParsed(null);
      setParseError(result.error);
      return;
    }
    setParsed(result.theme);
    setParseError(null);
    setTarget(defaultTargetMode(result.theme));
  }

  async function handleFile(file: File | null) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setParseError(`Plik przekracza limit ${Math.round(MAX_FILE_BYTES / 1024)} KB`);
      return;
    }
    const text = await file.text();
    handleParse(text);
  }

  async function handleImport() {
    if (!parsed) return;
    setSubmitting(true);
    try {
      const result = await importWidgetLabTheme(parsed, target);
      const extras: string[] = [];
      if (result.is_paired_auto) extras.push("light + dark");
      if (result.has_extended_data) extras.push("typografia/spacing/overrides");
      const desc = [
        result.ignored_fields.length
          ? `Pominięto ${result.ignored_fields.length} pól`
          : "Wszystkie obsługiwane pola zaimportowane",
        extras.length ? `(${extras.join(", ")})` : null,
      ]
        .filter(Boolean)
        .join(" ");
      notify.success(`Zaimportowano motyw "${result.name}"`, { description: desc });
      setRawJson("");
      setParsed(null);
      setConfirmOpen(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (e) {
      notify.error("Import nie powiódł się", { description: (e as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  // Podział tokenów na light/dark dla podglądu
  const lightEntries = preview
    ? Object.entries(preview.tokens_json).filter(([k]) => !k.startsWith("dark_"))
    : [];
  const darkEntries = preview
    ? Object.entries(preview.tokens_json).filter(([k]) => k.startsWith("dark_"))
    : [];

  const typo = preview?.typography_json ?? {};
  const spacing = preview?.spacing_json ?? {};
  const overrides = preview?.overrides_json ?? {};

  const hasTypography = Object.keys(typo).length > 0;
  const hasSpacing = Object.keys(spacing).length > 0;
  const hasOverrides = Object.keys(overrides).length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="rounded-md bg-muted p-2">
              <Boxes className="h-5 w-5" />
            </div>
            <div>
              <CardTitle>Integracja WidgetLab</CardTitle>
              <CardDescription>
                Importuj motywy wyeksportowane z aplikacji WidgetLab (schema_version 1.0).
                Obsługujemy kolory (light + dark), border-radius, box-shadow, typografię,
                skalę odstępów oraz nadpisania komponentów (z białej listy). Custom CSS jest
                pomijany.
              </CardDescription>
            </div>
            <Button asChild type="button" variant="outline">
              <Link to="/admin/settings/widgetlab/library">
                Otwórz bibliotekę UI
              </Link>
            </Button>
          </div>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle className="text-base">Katalog assetów UI</CardTitle>
              <CardDescription>
                Przeglądaj widgety, motywy, fonty i ikony z WidgetLab. Import zapisuje lokalny snapshot;
                motywy dodatkowo trafiają do brandingu AdminCore.
              </CardDescription>
            </div>
            <Button type="button" variant="outline" onClick={() => loadCatalog(catalogPage)} disabled={catalogLoading}>
              {catalogLoading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              Odśwież
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSearchCatalog();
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
                  variant={catalogType === type ? "default" : "outline"}
                  size="sm"
                  onClick={() => setCatalogType(type)}
                >
                  {assetTypeLabel(type)}
                </Button>
              ))}
              <Button type="button" size="sm" variant="secondary" onClick={handleSearchCatalog}>
                Szukaj
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>
              {catalogTotal > 0
                ? `Wyniki ${catalogFrom}-${catalogTo} z ${catalogTotal}`
                : "Brak wyników"}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => goToCatalogPage(catalogPage - 1)}
                disabled={catalogLoading || catalogPage <= 0}
              >
                Poprzednia
              </Button>
              <span>
                Strona {Math.min(catalogPage + 1, catalogPageCount)} / {catalogPageCount}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => goToCatalogPage(catalogPage + 1)}
                disabled={catalogLoading || catalogPage >= catalogPageCount - 1}
              >
                Następna
              </Button>
            </div>
          </div>

          {catalogError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>WidgetLab API niedostępne</AlertTitle>
              <AlertDescription>{catalogError}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-3">
            {catalogLoading && catalog.length === 0 ? (
              <div className="rounded-md border p-6 text-sm text-muted-foreground">
                Pobieranie katalogu WidgetLab...
              </div>
            ) : catalog.length === 0 ? (
              <div className="rounded-md border p-6 text-sm text-muted-foreground">
                Brak assetów dla bieżących filtrów.
              </div>
            ) : (
              catalog.map((item) => {
                const key = `${item.type}:${item.id}`;
                return (
                  <div key={key} className="flex flex-col gap-3 rounded-md border p-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">{assetTypeLabel(item.type)}</Badge>
                        {item.imported && (
                          <Badge variant={item.has_update ? "secondary" : "default"}>
                            {item.has_update ? "nowsza wersja" : "zaimportowany"}
                          </Badge>
                        )}
                        {item.status && <Badge variant="secondary">{item.status}</Badge>}
                        {item.category && <span className="text-xs text-muted-foreground">{item.category}</span>}
                      </div>
                      <div>
                        <div className="font-medium">{item.name}</div>
                        <div className="text-xs text-muted-foreground">slug: {item.slug}</div>
                      </div>
                      {item.description && (
                        <p className="line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
                      )}
                      {item.type === "theme" && item.metadata?.preview_colors && item.metadata.preview_colors.length > 0 && (
                        <ThemeColorPreview colors={item.metadata.preview_colors} />
                      )}
                      {item.tags && item.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {item.tags.slice(0, 8).map((tag) => (
                            <Badge key={tag} variant="outline" className="text-[10px]">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      onClick={() => handleCatalogImport(item)}
                      disabled={importingAssetKey === key}
                      className="lg:self-center"
                    >
                      {importingAssetKey === key ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="mr-2 h-4 w-4" />
                      )}
                      {item.imported ? "Aktualizuj" : "Importuj"}
                    </Button>
                  </div>
                );
              })
            )}
          </div>

          {catalogTotal > CATALOG_PAGE_SIZE && (
            <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => goToCatalogPage(catalogPage - 1)}
                disabled={catalogLoading || catalogPage <= 0}
              >
                Poprzednia
              </Button>
              <span>
                {catalogFrom}-{catalogTo} z {catalogTotal}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => goToCatalogPage(catalogPage + 1)}
                disabled={catalogLoading || catalogPage >= catalogPageCount - 1}
              >
                Następna
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Importuj motyw</CardTitle>
          <CardDescription>Wgraj plik .json lub wklej zawartość exportu z WidgetLab.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
            />
            <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>
              <Upload className="mr-2 h-4 w-4" />
              Wybierz plik JSON
            </Button>
            <span className="text-xs text-muted-foreground">Maks. {Math.round(MAX_FILE_BYTES / 1024)} KB</span>
          </div>

          <div className="space-y-2">
            <Label htmlFor="wl-json">lub wklej JSON</Label>
            <Textarea
              id="wl-json"
              value={rawJson}
              onChange={(e) => handleParse(e.target.value)}
              placeholder='{ "schema_version": "1.0", "name": "Mój motyw", ... }'
              className="font-mono text-xs min-h-[160px]"
            />
          </div>

          {parseError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Nieprawidłowy plik WidgetLab</AlertTitle>
              <AlertDescription>{parseError}</AlertDescription>
            </Alert>
          )}

          {parsed && preview && (
            <div className="space-y-4 rounded-md border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <FileJson className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">{parsed.name}</span>
                <Badge variant="outline">{parsed.theme_type}</Badge>
                <Badge variant="secondary">slug: {parsed.slug}</Badge>
                {preview.is_paired_auto && (
                  <Badge className="bg-emerald-600 hover:bg-emerald-600">paired auto</Badge>
                )}
              </div>
              {parsed.description && (
                <p className="text-sm text-muted-foreground">{parsed.description}</p>
              )}

              {isPaired ? (
                <Alert>
                  <CheckCircle2 className="h-4 w-4" />
                  <AlertTitle>Motyw zawiera pełną parę palet</AlertTitle>
                  <AlertDescription>
                    Light i dark zostaną zaimportowane razem — wybór trybu nie jest potrzebny.
                  </AlertDescription>
                </Alert>
              ) : (
                <div className="space-y-2">
                  <Label>Tryb mapowania kolorów</Label>
                  <RadioGroup
                    value={target}
                    onValueChange={(v) => setTarget(v as ImportTargetMode)}
                    className="grid gap-2 sm:grid-cols-3"
                  >
                    <label className="flex items-start gap-2 rounded-md border p-3 cursor-pointer hover:bg-accent">
                      <RadioGroupItem value="light" id="t-light" className="mt-1" />
                      <div className="space-y-1">
                        <div className="text-sm font-medium">Light</div>
                        <div className="text-xs text-muted-foreground">Tylko jasny tryb</div>
                      </div>
                    </label>
                    <label className="flex items-start gap-2 rounded-md border p-3 cursor-pointer hover:bg-accent">
                      <RadioGroupItem value="dark" id="t-dark" className="mt-1" />
                      <div className="space-y-1">
                        <div className="text-sm font-medium">Dark</div>
                        <div className="text-xs text-muted-foreground">Tylko ciemny tryb</div>
                      </div>
                    </label>
                    <label className="flex items-start gap-2 rounded-md border p-3 cursor-pointer hover:bg-accent">
                      <RadioGroupItem value="both" id="t-both" className="mt-1" />
                      <div className="space-y-1">
                        <div className="text-sm font-medium">Oba</div>
                        <div className="text-xs text-muted-foreground">Light + dark identyczne</div>
                      </div>
                    </label>
                  </RadioGroup>
                </div>
              )}

              <div className="space-y-2">
                <Label>Podgląd kolorów</Label>
                {preview.is_paired_auto && darkEntries.length > 0 ? (
                  <Tabs defaultValue="light">
                    <TabsList>
                      <TabsTrigger value="light">Light ({lightEntries.length})</TabsTrigger>
                      <TabsTrigger value="dark">Dark ({darkEntries.length})</TabsTrigger>
                    </TabsList>
                    <TabsContent value="light">
                      <ColorSwatches entries={lightEntries} />
                    </TabsContent>
                    <TabsContent value="dark">
                      <ColorSwatches entries={darkEntries} />
                    </TabsContent>
                  </Tabs>
                ) : (
                  <ColorSwatches entries={[...lightEntries, ...darkEntries]} />
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded border p-2 text-xs">
                  <span className="text-muted-foreground">border_radius:</span>{" "}
                  <code>{preview.border_radius ?? "(brak — użyje domyślnego)"}</code>
                </div>
                <div className="rounded border p-2 text-xs">
                  <span className="text-muted-foreground">box_shadow:</span>{" "}
                  <code className="break-all">{preview.box_shadow ?? "(brak)"}</code>
                </div>
              </div>

              {hasTypography && (
                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex items-center gap-2">
                    <Type className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">Typografia</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 text-xs">
                    {typo.fontFamily && (
                      <KeyValueList
                        title="Rodziny fontów"
                        items={Object.entries(typo.fontFamily).filter(([, v]) => !!v) as [string, string][]}
                      />
                    )}
                    {typo.fontSize && (
                      <KeyValueList title="Rozmiary" items={Object.entries(typo.fontSize)} />
                    )}
                    {typo.fontWeight && (
                      <KeyValueList title="Wagi" items={Object.entries(typo.fontWeight)} />
                    )}
                    {typo.lineHeight && (
                      <KeyValueList title="Line-height" items={Object.entries(typo.lineHeight)} />
                    )}
                  </div>
                </div>
              )}

              {hasSpacing && (
                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex items-center gap-2">
                    <Ruler className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">Skala odstępów ({Object.keys(spacing).length})</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                    {Object.entries(spacing).map(([k, v]) => (
                      <div key={k} className="rounded border px-2 py-1">
                        <div className="font-mono">{k}</div>
                        <div className="text-muted-foreground">{v}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {hasOverrides && (
                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex items-center gap-2">
                    <Component className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">
                      Nadpisania komponentów ({Object.keys(overrides).length})
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    {Object.entries(overrides).map(([component, props]) => (
                      <div key={component} className="rounded border p-2">
                        <div className="mb-1 font-medium">{component}</div>
                        <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                          {Object.entries(props).map(([prop, value]) => (
                            <div key={prop} className="rounded bg-muted px-2 py-1">
                              <span className="text-muted-foreground">{prop}:</span>{" "}
                              <code className="break-all">{value}</code>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {preview.ignored_fields.length > 0 && (
                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Pominięte pola ({preview.ignored_fields.length})</AlertTitle>
                  <AlertDescription>
                    <p className="mb-2 text-xs">
                      Te dane z WidgetLab nie zostaną zaimportowane:
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {preview.ignored_fields.map((f) => (
                        <Badge key={f} variant="outline" className="text-[10px]">
                          {f}
                        </Badge>
                      ))}
                    </div>
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" onClick={() => handleParse("")}>
                  Wyczyść
                </Button>
                <Button onClick={() => setConfirmOpen(true)} disabled={submitting}>
                  {submitting ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                  )}
                  Zaimportuj motyw
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Zaimportować motyw z WidgetLab?"
        description={
          parsed
            ? `Zostanie utworzony nowy motyw "${parsed.name}"${
                isPaired ? " z osobnymi paletami light i dark" : ` w trybie "${target}"`
              }. Aktywny branding nie zostanie zmieniony.`
            : ""
        }
        confirmLabel="Importuj"
        onConfirm={handleImport}
      />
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

function ThemeColorPreview({ colors }: { colors: Array<{ key: string; value: string }> }) {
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

function ColorSwatches({ entries }: { entries: [string, string][] }) {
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

function KeyValueList({ title, items }: { title: string; items: [string, string][] }) {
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
