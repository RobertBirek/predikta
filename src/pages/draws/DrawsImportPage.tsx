import { toast } from "sonner";
import { useState, useCallback, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateDrawImport, useDrawGames, useDrawImports } from "@/features/domains/draws/hooks";
import { supabase } from "@/integrations/supabase/client";
import { parseCSV } from "@/features/domains/draws/utils";
import type { DrawGame, DrawImport } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { Upload, FileText, X, CheckCircle, XCircle, Loader2, ArrowRight, Clock, History } from "lucide-react";

interface MappingConfig {
  draw_system_id: number;
  draw_date: number;
  main_numbers: number;
  special_numbers?: number;
}

export default function DrawsImportPage() {
  const qc = useQueryClient();
  const { data: games } = useDrawGames();
  const { data: imports, isLoading: importsLoading, isError: importsError } = useDrawImports();
  const [gameId, setGameId] = useState<string>("");
  const [dragOver, setDragOver] = useState(false);
  const [csvData, setCsvData] = useState<{ headers: string[]; rows: string[][] } | null>(null);
  const [fileName, setFileName] = useState("");
  const restoreFileFocus = useRef(false);
  const [mapping, setMapping] = useState<MappingConfig>({ draw_system_id: 0, draw_date: 1, main_numbers: 2 });
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    created: number;
    skipped: number;
    errors: number;
    total: number;
    status: string;
    statistics_failed?: boolean;
    error?: string;
  } | null>(null);

  const selectedGameId = gameId || (games?.[0]?.id ?? "");

  const handleFile = useCallback((file: File) => {
    if (!file.name.endsWith(".csv")) return;
    setFileName(file.name);
    setImportError(null);
    setResult(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const parsed = parseCSV(text);
      if (parsed.invalidLines.length) {
        setCsvData(null);
        toast.error(
          `Błędne wiersze CSV (${parsed.invalidLines.length}) — ${parsed.invalidLines.slice(0, 20).join(", ")}`,
        );
        return;
      }
      setCsvData(parsed);
      if (parsed.headers.length >= 3) {
        setMapping({ draw_system_id: 0, draw_date: 1, main_numbers: 2 });
      }
    };
    reader.readAsText(file);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    },
    [handleFile],
  );

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile],
  );

  const clearFile = () => {
    restoreFileFocus.current = true;
    setImportError(null);
    setCsvData(null);
    setFileName("");
    setResult(null);
  };

  const handleImport = async () => {
    if (!csvData || !selectedGameId) return;
    setImporting(true);
    setImportError(null);
    setResult(null);

    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setImportError("Brak aktywnej sesji. Zaloguj się ponownie.");
        return;
      }
      const resp = await fetch("/api/draws/import", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          game_id: selectedGameId,
          file_name: fileName,
          rows: csvData.rows,
          mapping,
        }),
      });

      if (resp.status === 401) return setImportError("Sesja wygasła. Zaloguj się ponownie.");
      if (resp.status === 403) return setImportError("Brak uprawnień do importu wyników.");
      if (resp.status === 400 || resp.status === 422)
        return setImportError("Nieprawidłowe dane. Sprawdź plik i mapowanie kolumn.");
      const json = await resp.json();
      if (
        !["completed", "completed_with_errors", "failed"].includes(json?.status) ||
        ![json.created, json.total, json.errors, json.skipped].every((n) => Number.isInteger(n) && n >= 0) ||
        (!resp.ok && json.status !== "failed")
      )
        throw new Error("Brak wyniku importu");
      setResult(json);
      if (json.error_details?.length) toast.error(json.error_details.slice(0, 3).join(" · "));
    } catch {
      setImportError("Nie udało się potwierdzić importu. Sprawdź historię przed ponowieniem.");
    } finally {
      await invalidateDrawImport(qc);
      setImporting(false);
    }
  };

  const previewRows = useMemo(() => csvData?.rows.slice(0, 5) ?? [], [csvData]);

  return (
    <div className="space-y-4">
      <PageHeader title="Import CSV" description="Importuj dane losowań z plików CSV." />

      {/* Game selector */}
      <div className="flex gap-2 flex-wrap">
        {games?.map((g: DrawGame) => (
          <button
            key={g.id}
            aria-pressed={selectedGameId === g.id}
            onClick={() => setGameId(g.id)}
            className={`px-3 py-1 rounded text-sm ${selectedGameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
        ))}
      </div>

      {!games?.length ? (
        <EmptyState title="Brak gier" description="Przed importowaniem zdefiniuj gry." />
      ) : (
        <>
          {/* Upload area */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
              dragOver ? "border-primary bg-primary/5" : "border-muted-foreground/25"
            }`}
          >
            {!csvData ? (
              <>
                <Upload className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
                <p className="text-sm text-muted-foreground mb-2">Przeciągnij plik CSV lub kliknij aby wybrać</p>
                <label className="inline-block cursor-pointer px-4 py-2 bg-primary text-primary-foreground rounded text-sm hover:opacity-90 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
                  Wybierz plik
                  <input
                    type="file"
                    accept=".csv"
                    onChange={handleFileInput}
                    className="sr-only"
                    ref={(input) => {
                      if (input && restoreFileFocus.current) {
                        restoreFileFocus.current = false;
                        input.focus();
                      }
                    }}
                  />
                </label>
                <p className="text-xs text-muted-foreground mt-2">Obsługiwane separatory: przecinek, średnik</p>
              </>
            ) : (
              <div className="text-left space-y-4">
                {/* File header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="h-5 w-5 text-muted-foreground" />
                    <span className="text-sm font-medium">{fileName}</span>
                    <span className="text-xs text-muted-foreground">
                      {csvData.rows.length} wierszy, {csvData.headers.length} kolumn
                    </span>
                  </div>
                  <button
                    aria-label={`Usuń plik ${fileName}`}
                    onClick={clearFile}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Column mapping */}
                <div className="rounded-lg border p-4 space-y-3 bg-muted/20">
                  <p className="text-sm font-medium">Mapowanie kolumn</p>
                  <p className="text-xs text-muted-foreground">
                    Wskaż które kolumny CSV odpowiadają poszczególnym polom:
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label htmlFor="csv-id" className="text-xs text-muted-foreground block mb-1">
                        ID losowania *
                      </label>
                      <select
                        id="csv-id"
                        autoFocus
                        value={mapping.draw_system_id}
                        onChange={(e) => setMapping({ ...mapping, draw_system_id: Number(e.target.value) })}
                        className="w-full rounded border px-2 py-1.5 text-sm bg-background"
                      >
                        {csvData.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="csv-date" className="text-xs text-muted-foreground block mb-1">
                        Data losowania *
                      </label>
                      <select
                        id="csv-date"
                        value={mapping.draw_date}
                        onChange={(e) => setMapping({ ...mapping, draw_date: Number(e.target.value) })}
                        className="w-full rounded border px-2 py-1.5 text-sm bg-background"
                      >
                        {csvData.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="csv-main" className="text-xs text-muted-foreground block mb-1">
                        Liczby główne *
                      </label>
                      <select
                        id="csv-main"
                        value={mapping.main_numbers}
                        onChange={(e) => setMapping({ ...mapping, main_numbers: Number(e.target.value) })}
                        className="w-full rounded border px-2 py-1.5 text-sm bg-background"
                      >
                        {csvData.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="csv-special" className="text-xs text-muted-foreground block mb-1">
                        Liczby specjalne
                      </label>
                      <select
                        id="csv-special"
                        value={mapping.special_numbers ?? ""}
                        onChange={(e) =>
                          setMapping({
                            ...mapping,
                            special_numbers: e.target.value ? Number(e.target.value) : undefined,
                          })
                        }
                        className="w-full rounded border px-2 py-1.5 text-sm bg-background"
                      >
                        <option value="">— pomiń —</option>
                        {csvData.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <button
                    onClick={handleImport}
                    disabled={importing || !selectedGameId}
                    className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2 disabled:opacity-50"
                  >
                    {importing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Importowanie...
                      </>
                    ) : (
                      <>
                        <ArrowRight className="h-4 w-4" /> Importuj dane
                      </>
                    )}
                  </button>
                </div>

                {/* Preview table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border rounded">
                    <thead>
                      <tr className="bg-muted/50">
                        {csvData.headers.map((h, i) => (
                          <th key={i} className="p-2 text-left font-medium whitespace-nowrap">
                            {h}
                            {i === mapping.draw_system_id && <span className="text-primary ml-1">[ID]</span>}
                            {i === mapping.draw_date && <span className="text-primary ml-1">[data]</span>}
                            {i === mapping.main_numbers && <span className="text-primary ml-1">[liczby]</span>}
                            {i === mapping.special_numbers && <span className="text-amber-500 ml-1">[specj.]</span>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, ri) => (
                        <tr key={ri} className="border-t">
                          {row.map((cell, ci) => (
                            <td key={ci} className="p-2 whitespace-nowrap">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Import result */}
          {importError && <p role="alert">{importError}</p>}
          {result && (
            <div
              role={result.status === "completed" ? "status" : "alert"}
              className={`rounded-xl border p-4 ${result.status !== "completed" ? "border-destructive" : "border-border"}`}
            >
              <div className="flex items-center gap-2 mb-2">
                {result.status !== "completed" ? (
                  <XCircle className="h-5 w-5 text-red-500" />
                ) : (
                  <CheckCircle className="h-5 w-5 text-green-500" />
                )}
                <span className="font-medium text-sm">
                  {result.status === "completed"
                    ? "Import zakończony"
                    : result.status === "completed_with_errors"
                      ? "Import częściowy"
                      : "Błąd importu"}
                </span>
              </div>
              {result.statistics_failed && (
                <p>
                  Nie udało się przeliczyć statystyk. Ponów import tego samego pliku. Zapisane wyniki zostaną pominięte.
                </p>
              )}
              {result.error && <p>{result.error}</p>}
              <div className="grid gap-1 text-sm">
                <div className="flex justify-between">
                  <span>Wierszy łącznie:</span>
                  <span className="font-mono">{result.total}</span>
                </div>
                <div className="flex justify-between">
                  <span>Zaimportowano:</span>
                  <span className="font-mono text-green-600">{result.created}</span>
                </div>
                {result.skipped > 0 && (
                  <div className="flex justify-between">
                    <span>Pominięto:</span>
                    <span className="font-mono text-amber-600">{result.skipped}</span>
                  </div>
                )}
                {result.errors > 0 && (
                  <div className="flex justify-between">
                    <span>Błędy:</span>
                    <span className="font-mono text-red-600">{result.errors}</span>
                  </div>
                )}
              </div>
              {result.created > 0 && (
                <p className="text-xs text-muted-foreground mt-2">
                  Przejdź do Historii lub Statystyk aby zobaczyć zaimportowane dane. Użyj przycisku "Przelicz" na
                  stronie Statystyki.
                </p>
              )}
            </div>
          )}

          {/* Import history */}
          <div className="rounded-xl border">
            <div className="p-4 border-b">
              <h3 className="font-medium flex items-center gap-2">
                <History className="h-4 w-4" />
                Historia importów
              </h3>
            </div>
            <div className="p-4">
              {importsError ? (
                <p role="alert">Nie udało się pobrać historii importów.</p>
              ) : importsLoading ? (
                <LoadingState title="Historia" />
              ) : !imports?.length ? (
                <EmptyState
                  title="Brak importów"
                  description="Historia importów pojawi się po pierwszym przesłaniu pliku."
                />
              ) : (
                <div className="space-y-2">
                  {imports.map((imp: DrawImport) => (
                    <div key={imp.id} className="flex items-center justify-between rounded-lg border p-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm">{imp.file_name}</span>
                          <span
                            className={`text-xs px-1.5 py-0.5 rounded ${
                              imp.status === "completed"
                                ? "bg-green-100 text-green-700"
                                : imp.status === "failed"
                                  ? "bg-red-100 text-red-700"
                                  : imp.status === "processing"
                                    ? "bg-blue-100 text-blue-700"
                                    : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {imp.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {new Date(imp.created_at).toLocaleDateString("pl-PL")}
                          </span>
                          {imp.processed_count > 0 && <span>+{imp.processed_count} rekordów</span>}
                          {imp.error_count > 0 && <span className="text-red-500">{imp.error_count} błędów</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
