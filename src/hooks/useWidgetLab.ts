import { useEffect, useMemo, useRef, useState } from "react";
import { notify } from '@/features/shared/helpers/messages';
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

const MAX_FILE_BYTES = 100 * 1024;
const CATALOG_PAGE_SIZE = 20;

export function useWidgetLab() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [catalog, setCatalog] = useState<WidgetLabCatalogItem[]>([]);
  const [catalogType, setCatalogType] = useState<WidgetLabAssetType | "all">("all");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogPage, setCatalogPage] = useState(0);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [importingAssetKey, setImportingAssetKey] = useState<string | null>(null);
  const [selectedCatalogIds, setSelectedCatalogIds] = useState<Set<string>>(new Set());
  const [batchImporting, setBatchImporting] = useState(false);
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

  async function handleBatchImport() {
    const selected = catalog.filter((item) => selectedCatalogIds.has(`${item.type}:${item.id}`));
    if (selected.length === 0) return;
    setBatchImporting(true);
    let success = 0;
    let fail = 0;
    await Promise.allSettled(
      selected.map(async (item) => {
        try {
          const result = await importWidgetLabAsset({ asset_type: item.type, source_id: item.id });
          if (item.type === "theme") {
            const theme = exportedAssetToTheme(result.exported);
            if (theme) {
              await importWidgetLabTheme(theme, defaultTargetMode(theme));
            }
          }
          success++;
        } catch {
          fail++;
        }
      }),
    );
    setSelectedCatalogIds(new Set());
    setBatchImporting(false);
    if (fail === 0) {
      notify.success(`Zaimportowano ${success} asset(ów)`);
    } else {
      notify.success(`Zaimportowano ${success} asset(ów), ${fail} błędów`);
    }
    await loadCatalog(catalogPage);
  }

  function toggleCatalogSelection(key: string) {
    setSelectedCatalogIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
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

  return {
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
    setCatalogType,
    setCatalogSearch,
    setTarget,
    setConfirmOpen,
    loadCatalog,
    handleSearchCatalog,
    goToCatalogPage,
    handleCatalogImport,
    selectedCatalogIds,
    batchImporting,
    handleBatchImport,
    toggleCatalogSelection,
    handleParse,
    handleFile,
    handleImport,
  };
}
