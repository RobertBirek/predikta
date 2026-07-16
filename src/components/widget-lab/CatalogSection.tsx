import { Download, Loader2, RefreshCw, Search, AlertCircle, CheckSquare, Square, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { WidgetLabAssetType, WidgetLabCatalogItem } from "@/lib/widgetlabAssetsApi";
import { assetTypeLabel } from "./helpers";
import { ThemeColorPreview } from "./utils";

interface CatalogSectionProps {
  catalog: WidgetLabCatalogItem[];
  catalogType: WidgetLabAssetType | "all";
  catalogSearch: string;
  catalogPage: number;
  catalogTotal: number;
  catalogLoading: boolean;
  catalogError: string | null;
  importingAssetKey: string | null;
  catalogPageCount: number;
  catalogFrom: number;
  catalogTo: number;
  onCatalogTypeChange: (type: WidgetLabAssetType | "all") => void;
  onCatalogSearchChange: (search: string) => void;
  onSearch: () => void;
  onGoToPage: (page: number) => void;
  onRefresh: () => void;
  onImport: (item: WidgetLabCatalogItem) => void;
  selectedCatalogIds: Set<string>;
  batchImporting: boolean;
  onToggleSelection: (key: string) => void;
  onBatchImport: () => void;
}

export function CatalogSection(props: CatalogSectionProps) {
  const {
    catalog,
    catalogType,
    catalogSearch,
    catalogPage,
    catalogTotal,
    catalogLoading,
    catalogError,
    importingAssetKey,
    catalogPageCount,
    catalogFrom,
    catalogTo,
    selectedCatalogIds,
    batchImporting,
    onCatalogTypeChange,
    onCatalogSearchChange,
    onSearch,
    onGoToPage,
    onRefresh,
    onImport,
    onToggleSelection,
    onBatchImport,
  } = props;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <CardTitle className="text-base">Katalog assetów UI</CardTitle>
            <CardDescription>
              Przeglądaj widgety, motywy, fonty, ikony, sekcje i strony z WidgetLab. Import zapisuje lokalny snapshot;
              motywy dodatkowo trafiają do brandingu AdminCore.
            </CardDescription>
          </div>
          <Button type="button" variant="outline" onClick={onRefresh} disabled={catalogLoading}>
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
              onChange={(e) => onCatalogSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onSearch();
              }}
              className="pl-9"
              placeholder="Szukaj po nazwie, slugu lub opisie"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {(["all", "widget", "theme", "font", "icon", "section", "page"] as const).map((type) => (
              <Button
                key={type}
                type="button"
                variant={catalogType === type ? "default" : "outline"}
                size="sm"
                onClick={() => onCatalogTypeChange(type)}
              >
                {assetTypeLabel(type)}
              </Button>
            ))}
            <Button type="button" size="sm" variant="secondary" onClick={onSearch}>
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
              onClick={() => onGoToPage(catalogPage - 1)}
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
              onClick={() => onGoToPage(catalogPage + 1)}
              disabled={catalogLoading || catalogPage >= catalogPageCount - 1}
            >
              Następna
            </Button>
          </div>
        </div>

        {selectedCatalogIds.size > 0 && (
          <div className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2">
            <span className="text-sm font-medium">Wybrano {selectedCatalogIds.size} asset(ów)</span>
            <Button
              type="button"
              size="sm"
              onClick={onBatchImport}
              disabled={batchImporting}
            >
              {batchImporting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Truck className="mr-2 h-4 w-4" />
              )}
              Importuj zaznaczone
            </Button>
          </div>
        )}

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
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => onToggleSelection(key)}
                      className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      {selectedCatalogIds.has(key) ? (
                        <CheckSquare className="h-5 w-5 text-primary" />
                      ) : (
                        <Square className="h-5 w-5" />
                      )}
                    </button>
                    <div className="space-y-2 min-w-0">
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
                  </div>
                  <Button
                    type="button"
                    onClick={() => onImport(item)}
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

        {catalogTotal > 20 && (
          <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onGoToPage(catalogPage - 1)}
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
              onClick={() => onGoToPage(catalogPage + 1)}
              disabled={catalogLoading || catalogPage >= catalogPageCount - 1}
            >
              Następna
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
