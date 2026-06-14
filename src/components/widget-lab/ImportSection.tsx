import { FileJson, Upload, AlertCircle, CheckCircle2, Type, Ruler, Component, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { WidgetLabTheme, ImportTargetMode, MapResult } from "@/lib/widgetlabThemeMapper";
import { ColorSwatches, KeyValueList } from "./utils";

interface ImportSectionProps {
  fileInputRef: React.RefObject<HTMLInputElement>;
  rawJson: string;
  parsed: WidgetLabTheme | null;
  parseError: string | null;
  target: ImportTargetMode;
  preview: MapResult | null;
  submitting: boolean;
  isPaired: boolean;
  lightEntries: [string, string][];
  darkEntries: [string, string][];
  typo: Record<string, unknown>;
  spacing: Record<string, string>;
  overrides: Record<string, Record<string, string>>;
  hasTypography: boolean;
  hasSpacing: boolean;
  hasOverrides: boolean;
  onFile: (file: File | null) => void;
  onParse: (text: string) => void;
  onImport: () => void;
  onTargetChange: (target: ImportTargetMode) => void;
  onConfirmOpenChange: (open: boolean) => void;
}

export function ImportSection(props: ImportSectionProps) {
  const {
    fileInputRef,
    rawJson,
    parsed,
    parseError,
    target,
    preview,
    submitting,
    isPaired,
    lightEntries,
    darkEntries,
    typo,
    spacing,
    overrides,
    hasTypography,
    hasSpacing,
    hasOverrides,
    onFile,
    onParse,
    onImport,
    onTargetChange,
    onConfirmOpenChange,
  } = props;

  return (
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
            onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          />
          <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>
            <Upload className="mr-2 h-4 w-4" />
            Wybierz plik JSON
          </Button>
          <span className="text-xs text-muted-foreground">Maks. 100 KB</span>
        </div>

        <div className="space-y-2">
          <Label htmlFor="wl-json">lub wklej JSON</Label>
          <Textarea
            id="wl-json"
            value={rawJson}
            onChange={(e) => onParse(e.target.value)}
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
                  onValueChange={(v) => onTargetChange(v as ImportTargetMode)}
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
                  {(typo as Record<string, Record<string, string> | undefined>).fontFamily && (
                    <KeyValueList
                      title="Rodziny fontów"
                      items={Object.entries((typo as Record<string, Record<string, string>>).fontFamily).filter(([, v]) => !!v) as [string, string][]}
                    />
                  )}
                  {(typo as Record<string, Record<string, string> | undefined>).fontSize && (
                    <KeyValueList title="Rozmiary" items={Object.entries((typo as Record<string, Record<string, string>>).fontSize)} />
                  )}
                  {(typo as Record<string, Record<string, string> | undefined>).fontWeight && (
                    <KeyValueList title="Wagi" items={Object.entries((typo as Record<string, Record<string, string>>).fontWeight)} />
                  )}
                  {(typo as Record<string, Record<string, string> | undefined>).lineHeight && (
                    <KeyValueList title="Line-height" items={Object.entries((typo as Record<string, Record<string, string>>).lineHeight)} />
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
              <Button variant="ghost" onClick={() => onParse("")}>
                Wyczyść
              </Button>
              <Button onClick={() => onConfirmOpenChange(true)} disabled={submitting}>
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
  );
}
