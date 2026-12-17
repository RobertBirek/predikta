import { useState, useMemo } from "react";
import { z } from "zod";
import YAML from "yaml";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Copy, Download, FileJson, Terminal, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const manifestSchema = z.object({
  slug: z.string().regex(slugPattern, "Tylko małe litery, cyfry i myślniki"),
  name: z.string().min(1, "Nazwa jest wymagana"),
  baseUrl: z.string().url("Nieprawidłowy URL").min(1),
  additionalRedirectUrls: z.string().optional(),
  supabaseBaseUrl: z.string().url("Nieprawidłowy URL").min(1),
  supabaseProjectId: z.string().min(1, "ID projektu jest wymagane"),
  composeProjectName: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, "Bezpieczna nazwa Docker"),
  dataRoot: z.string().min(1, "Ścieżka danych jest wymagana"),
  bindIp: z.string().min(1),
  webPort: z.coerce.number().int().positive().max(65535),
  kongPort: z.coerce.number().int().positive().max(65535),
  studioPort: z.coerce.number().int().positive().max(65535),
  metaPort: z.coerce.number().int().positive().max(65535),
  appVersion: z.string().min(1),
  gitSha: z.string().min(1),
  imageWeb: z.string().min(1),
  imageApi: z.string().min(1),
  imageFunctions: z.string().min(1),
  disabledModules: z.string().optional(),
});

const toSlug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/^-+|-+$/g, "") || "";

const deriveSupabaseUrl = (baseUrl: string) => {
  try {
    const url = new URL(baseUrl);
    const host = url.hostname;
    const supabaseHost = host.startsWith("admin.") ? "supabase." + host.slice(6) : "supabase." + host;
    return `${url.protocol}//${supabaseHost}`;
  } catch {
    return "";
  }
};

const ADVANCED_FIELDS: { key: string; label: string; placeholder: string; type?: string; hint?: string }[] = [
  { key: "supabaseProjectId", label: "ID projektu Supabase", placeholder: "Auto: slug" },
  { key: "composeProjectName", label: "Nazwa projektu Docker", placeholder: "Auto: slug" },
  { key: "additionalRedirectUrls", label: "Dodatkowe URL-e przekierowań (CSV)", placeholder: "" },
  { key: "dataRoot", label: "Katalog danych (DATA_ROOT)", placeholder: "./volumes" },
  { key: "bindIp", label: "Bind IP", placeholder: "127.0.0.1" },
  { key: "webPort", label: "Web port", placeholder: "8080", type: "number" },
  { key: "kongPort", label: "Kong port", placeholder: "8000", type: "number" },
  { key: "studioPort", label: "Studio port", placeholder: "3000", type: "number" },
  { key: "metaPort", label: "Meta port", placeholder: "8081", type: "number" },
  { key: "appVersion", label: "Wersja aplikacji", placeholder: "0.1.0" },
  { key: "gitSha", label: "Git SHA", placeholder: "local" },
  { key: "imageWeb", label: "Obraz web", placeholder: "admincore-web:local" },
  { key: "imageApi", label: "Obraz API", placeholder: "admincore-api:local" },
  { key: "imageFunctions", label: "Obraz functions", placeholder: "admincore-functions:local" },
  {
    key: "disabledModules",
    label: "Wyłączone moduły (CSV)",
    placeholder: "np. payments, api_admin",
    hint: "Klucze: payments, payments_admin, api_admin, ai_admin, webhooks_admin, analytics_admin, widgetlab_admin",
  },
];

const buildYaml = (values: Record<string, string>) => {
  const data: Record<string, unknown> = {
    app: {
      slug: values.slug,
      name: values.name,
      baseUrl: values.baseUrl,
    },
    supabase: {
      baseUrl: values.supabaseBaseUrl,
      projectId: values.supabaseProjectId,
    },
    deploy: {
      composeProjectName: values.composeProjectName,
      dataRoot: values.dataRoot,
      bindIp: values.bindIp,
      webPort: Number(values.webPort),
      kongPort: Number(values.kongPort),
      studioPort: Number(values.studioPort),
      metaPort: Number(values.metaPort),
    },
    version: {
      app: values.appVersion,
      gitSha: values.gitSha,
    },
    images: {
      web: values.imageWeb,
      api: values.imageApi,
      functions: values.imageFunctions,
    },
    modules: {
      disabled: values.disabledModules
        ? values.disabledModules
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    },
  };

  if (values.additionalRedirectUrls) {
    (data.app as Record<string, unknown>).additionalRedirectUrls = values.additionalRedirectUrls
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }

  return YAML.stringify(data, { lineWidth: 120 });
};

const downloadYaml = (yaml: string, slug: string) => {
  const blob = new Blob([yaml], { type: "text/yaml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `instances/${slug || "app"}.instance.yaml`;
  a.click();
  URL.revokeObjectURL(url);
};

export default function NewInstancePage() {
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [previewTab, setPreviewTab] = useState<"yaml" | "cli">("yaml");

  const slug = useMemo(() => toSlug(name), [name]);
  const supabaseUrl = useMemo(() => deriveSupabaseUrl(baseUrl), [baseUrl]);

  const merged = useMemo(() => {
    const m: Record<string, string> = {
      slug,
      name,
      baseUrl,
      supabaseBaseUrl: supabaseUrl,
      supabaseProjectId: slug,
      composeProjectName: slug,
      additionalRedirectUrls: "",
      dataRoot: "./volumes",
      bindIp: "127.0.0.1",
      webPort: "8080",
      kongPort: "8000",
      studioPort: "3000",
      metaPort: "8081",
      appVersion: "0.1.0",
      gitSha: "local",
      imageWeb: "admincore-web:local",
      imageApi: "admincore-api:local",
      imageFunctions: "admincore-functions:local",
      disabledModules: "",
    };
    for (const [k, v] of Object.entries(overrides)) {
      if (v) m[k] = v;
    }
    return m;
  }, [name, baseUrl, slug, supabaseUrl, overrides]);

  const validation = useMemo(() => manifestSchema.safeParse(merged), [merged]);

  const yamlOutput = useMemo(() => {
    if (!name || !baseUrl) return "# Wypełnij nazwę aplikacji i adres URL, aby wygenerować manifest.";
    if (!validation.success) return "# Nieprawidłowa konfiguracja — sprawdź wartości";
    return buildYaml(merged);
  }, [name, baseUrl, merged, validation.success]);

  const cliCommand = slug
    ? `npm run instance:provision -- --manifest instances/${slug}.instance.yaml`
    : "npm run instance:provision -- --manifest instances/<app-slug>.instance.yaml";

  const isValid = validation.success && name.length > 0 && baseUrl.length > 0;

  const copyToClipboard = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast.success("Skopiowano do schowka");
  };

  const setOverride = (key: string, value: string) => {
    setOverrides((prev) => {
      const next = { ...prev };
      if (value) {
        next[key] = value;
      } else {
        delete next[key];
      }
      return next;
    });
  };

  const resetOverrides = () => setOverrides({});

  const derived = useMemo(
    () => [
      { label: "Identyfikator (slug)", value: slug || "—" },
      { label: "URL Supabase", value: supabaseUrl || "—" },
      { label: "Nazwa projektu Docker", value: slug || "—" },
    ],
    [slug, supabaseUrl],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Nowa instancja</h1>
        <p className="text-muted-foreground">
          Kreator manifestu nowej aplikacji opartej na AdminCore. Po wygenerowaniu manifestu uruchom provisioning na
          docelowym VPS.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Podstawowe informacje</CardTitle>
          <CardDescription>
            Wpisz nazwę aplikacji i główny adres URL panelu admina — resztę dopasujemy automatycznie.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">Nazwa aplikacji</Label>
              <Input id="name" placeholder="Moja Aplikacja" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="baseUrl">Adres panelu admina</Label>
              <Input
                id="baseUrl"
                placeholder="https://admin.moja-aplikacja.pl"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
              {baseUrl && !validation.success && validation.error?.issues.some((i) => i.path.includes("baseUrl")) && (
                <p className="text-xs text-destructive">Nieprawidłowy URL</p>
              )}
            </div>
          </div>

          {name && baseUrl && (
            <>
              <Separator />
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                  Wygenerowane automatycznie
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  {derived.map((d) => (
                    <div key={d.label} className="rounded-lg border bg-muted/30 px-3 py-2">
                      <div className="text-xs text-muted-foreground">{d.label}</div>
                      <div className="text-sm font-mono truncate">{d.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          <Collapsible open={showAdvanced} onOpenChange={setShowAdvanced}>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="flex items-center gap-1 text-muted-foreground">
                {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                Zaawansowane
                {Object.keys(overrides).length > 0 && (
                  <span className="ml-1 text-xs bg-primary text-primary-foreground rounded-full px-1.5 py-0.5">
                    {Object.keys(overrides).length}
                  </span>
                )}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-4 pt-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {ADVANCED_FIELDS.map((field) => (
                  <div key={field.key} className="space-y-1">
                    <Label htmlFor={`adv-${field.key}`} className="text-xs">
                      {field.label}
                    </Label>
                    <Input
                      id={`adv-${field.key}`}
                      placeholder={field.placeholder}
                      type={field.type || "text"}
                      value={overrides[field.key] ?? ""}
                      onChange={(e) => setOverride(field.key, e.target.value)}
                    />
                    {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
                  </div>
                ))}
              </div>
              {Object.keys(overrides).length > 0 && (
                <Button variant="ghost" size="sm" onClick={resetOverrides}>
                  Resetuj nadpisywanie
                </Button>
              )}
            </CollapsibleContent>
          </Collapsible>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Podgląd manifestu</CardTitle>
          <CardDescription>
            Sprawdź wygenerowany YAML przed pobraniem. Manifest nie zawiera sekretów — są generowane na VPS.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={previewTab} onValueChange={(v) => setPreviewTab(v as "yaml" | "cli")}>
            <TabsList className="mb-4">
              <TabsTrigger value="yaml">
                <FileJson className="h-4 w-4 mr-1" />
                YAML
              </TabsTrigger>
              <TabsTrigger value="cli">
                <Terminal className="h-4 w-4 mr-1" />
                Komenda CLI
              </TabsTrigger>
            </TabsList>

            <TabsContent value="yaml">
              <div className="relative">
                <pre
                  tabIndex={0}
                  aria-label="Podgląd YAML"
                  className="rounded-lg bg-muted p-4 text-xs overflow-auto max-h-96"
                >
                  {yamlOutput}
                </pre>
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute top-2 right-2"
                  onClick={() => copyToClipboard(yamlOutput)}
                  title="Kopiuj YAML"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="cli">
              <div className="relative">
                <pre tabIndex={0} aria-label="Polecenie CLI" className="overflow-auto rounded-lg bg-muted p-4 text-xs">
                  {cliCommand}
                </pre>
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute top-2 right-2"
                  onClick={() => copyToClipboard(cliCommand)}
                  title="Kopiuj komendę"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </TabsContent>
          </Tabs>

          <div className="flex flex-wrap gap-2 mt-4">
            <Button disabled={!isValid} onClick={() => downloadYaml(yamlOutput, slug)}>
              <Download className="h-4 w-4 mr-1" />
              Pobierz manifest
            </Button>
            <Button variant="outline" disabled={!isValid} onClick={() => copyToClipboard(cliCommand)}>
              <Terminal className="h-4 w-4 mr-1" />
              Kopiuj komendę
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Instrukcja</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <ol className="list-decimal list-inside space-y-1">
            <li>Wpisz nazwę aplikacji i adres URL — reszta dopasuje się automatycznie.</li>
            <li>
              Opcjonalnie rozwiń <strong>Zaawansowane</strong>, by nadpisać poszczególne wartości.
            </li>
            <li>
              Pobierz plik manifestu (<code>.instance.yaml</code>).
            </li>
            <li>
              Przenieś plik do katalogu <code>instances/</code> w checkoutcie AdminCore na docelowym VPS.
            </li>
            <li>
              Uruchom provisioning: <code>{cliCommand}</code>
            </li>
            <li>
              Po zakończeniu otwórz przeglądarkę na <code>{baseUrl || "https://..."}</code>.
            </li>
            <li>
              Jeśli factory zwróci <code>needs_setup</code>, przejdź przez <code>/setup</code>, aby utworzyć pierwszego
              super_admina.
            </li>
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
