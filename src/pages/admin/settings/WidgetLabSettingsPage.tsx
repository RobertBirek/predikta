import { useMemo, useRef, useState } from "react";
import { Boxes, FileJson, Loader2, Upload, AlertCircle, CheckCircle2, Type, Ruler, Component } from "lucide-react";
import { notify } from '@/features/shared/helpers/messages';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";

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

export default function WidgetLabSettingsPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rawJson, setRawJson] = useState("");
  const [parsed, setParsed] = useState<WidgetLabTheme | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [target, setTarget] = useState<ImportTargetMode>("light");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isPaired = parsed ? isPairedTheme(parsed) : false;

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
