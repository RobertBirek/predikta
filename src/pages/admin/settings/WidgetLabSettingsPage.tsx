import { useMemo, useRef, useState } from "react";
import { Boxes, FileJson, Loader2, Upload, AlertCircle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";

import {
  parseWidgetLabJson,
  mapWidgetLabToBrandingTheme,
  defaultTargetMode,
  type WidgetLabTheme,
  type ImportTargetMode,
  type MapResult,
} from "@/lib/widgetlabThemeMapper";
import { importWidgetLabTheme } from "@/lib/widgetlabThemeApi";

const MAX_FILE_BYTES = 100 * 1024; // 100 KB

export default function WidgetLabSettingsPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rawJson, setRawJson] = useState("");
  const [parsed, setParsed] = useState<WidgetLabTheme | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [target, setTarget] = useState<ImportTargetMode>("light");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
      toast.success(`Zaimportowano motyw "${result.name}"`, {
        description: result.ignored_fields.length
          ? `Pominięto ${result.ignored_fields.length} pól nieobsługiwanych w MVP`
          : "Wszystkie pola zostały zaimportowane",
      });
      setRawJson("");
      setParsed(null);
      setConfirmOpen(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (e) {
      toast.error("Import nie powiódł się", { description: (e as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  const colorEntries = preview ? Object.entries(preview.tokens_json).slice(0, 24) : [];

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
                MVP obsługuje kolory, border-radius i box-shadow. Typografia, spacing
                i component overrides zostaną dodane w kolejnych etapach.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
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
              </div>
              {parsed.description && (
                <p className="text-sm text-muted-foreground">{parsed.description}</p>
              )}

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

              <div className="space-y-2">
                <Label>Podgląd kolorów ({colorEntries.length})</Label>
                <div className="grid grid-cols-6 gap-2 sm:grid-cols-8 md:grid-cols-12">
                  {colorEntries.map(([k, v]) => (
                    <div key={k} className="flex flex-col items-center gap-1" title={`${k}: ${v}`}>
                      <div
                        className="h-8 w-8 rounded border"
                        style={{ backgroundColor: v }}
                      />
                      <span className="truncate w-full text-center text-[10px] text-muted-foreground">
                        {k.replace(/_color$/, "").replace(/^dark_/, "d.")}
                      </span>
                    </div>
                  ))}
                </div>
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

              {preview.ignored_fields.length > 0 && (
                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Pominięte pola ({preview.ignored_fields.length})</AlertTitle>
                  <AlertDescription>
                    <p className="mb-2 text-xs">
                      Te dane z WidgetLab nie zostaną zaimportowane w obecnej wersji:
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
            ? `Zostanie utworzony nowy motyw "${parsed.name}" w trybie "${target}". Aktywny branding nie zostanie zmieniony.`
            : ""
        }
        confirmLabel="Importuj"
        onConfirm={handleImport}
      />
    </div>
  );
}
