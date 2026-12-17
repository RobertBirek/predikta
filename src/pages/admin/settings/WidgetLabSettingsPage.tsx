import { Link } from "react-router-dom";
import { Boxes } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { useWidgetLab } from "@/hooks/useWidgetLab";
import { CatalogSection } from "@/components/widget-lab/CatalogSection";
import { ImportSection } from "@/components/widget-lab/ImportSection";

export default function WidgetLabSettingsPage() {
  const {
    fileInputRef,
    catalog,
    catalogType,
    catalogSearch,
    catalogPage,
    catalogTotal,
    catalogLoading,
    catalogError,
    importingAssetKey,
    rawJson,
    parsed,
    parseError,
    target,
    confirmOpen,
    submitting,
    isPaired,
    catalogPageCount,
    catalogFrom,
    catalogTo,
    preview,
    lightEntries,
    darkEntries,
    typo,
    spacing,
    overrides,
    hasTypography,
    hasSpacing,
    hasOverrides,
    selectedCatalogIds,
    batchImporting,
    setCatalogType,
    setCatalogSearch,
    setTarget,
    setConfirmOpen,
    loadCatalog,
    handleSearchCatalog,
    goToCatalogPage,
    handleCatalogImport,
    handleBatchImport,
    toggleCatalogSelection,
    handleParse,
    handleFile,
    handleImport,
  } = useWidgetLab();

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col items-start gap-3 lg:flex-row">
            <div className="rounded-md bg-muted p-2">
              <Boxes className="h-5 w-5" />
            </div>
            <div>
              <CardTitle>Integracja WidgetLab</CardTitle>
              <CardDescription>
                Importuj motywy wyeksportowane z aplikacji WidgetLab (schema_version 1.1). Obsługujemy kolory (light +
                dark), border-radius, box-shadow, typografię, skalę odstępów oraz nadpisania komponentów (z białej
                listy). Custom CSS jest pomijany.
              </CardDescription>
            </div>
            <Button asChild type="button" variant="outline">
              <Link to="/admin/settings/widgetlab/library">Otwórz bibliotekę UI</Link>
            </Button>
          </div>
        </CardHeader>
      </Card>

      <CatalogSection
        catalog={catalog}
        catalogType={catalogType}
        catalogSearch={catalogSearch}
        catalogPage={catalogPage}
        catalogTotal={catalogTotal}
        catalogLoading={catalogLoading}
        catalogError={catalogError}
        importingAssetKey={importingAssetKey}
        catalogPageCount={catalogPageCount}
        catalogFrom={catalogFrom}
        catalogTo={catalogTo}
        onCatalogTypeChange={setCatalogType}
        onCatalogSearchChange={setCatalogSearch}
        onSearch={handleSearchCatalog}
        onGoToPage={goToCatalogPage}
        onRefresh={() => loadCatalog(catalogPage)}
        onImport={handleCatalogImport}
        selectedCatalogIds={selectedCatalogIds}
        batchImporting={batchImporting}
        onToggleSelection={toggleCatalogSelection}
        onBatchImport={handleBatchImport}
      />

      <ImportSection
        fileInputRef={fileInputRef as React.RefObject<HTMLInputElement>}
        rawJson={rawJson}
        parsed={parsed}
        parseError={parseError}
        target={target}
        preview={preview}
        submitting={submitting}
        isPaired={isPaired}
        lightEntries={lightEntries}
        darkEntries={darkEntries}
        typo={typo as Record<string, unknown>}
        spacing={spacing}
        overrides={overrides}
        hasTypography={hasTypography}
        hasSpacing={hasSpacing}
        hasOverrides={hasOverrides}
        onFile={handleFile}
        onParse={handleParse}
        onImport={handleImport}
        onTargetChange={setTarget}
        onConfirmOpenChange={setConfirmOpen}
      />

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
