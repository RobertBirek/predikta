import { useState, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import YAML from 'yaml';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Copy, Download, Eye, FileJson, Terminal } from 'lucide-react';
import { toast } from 'sonner';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const manifestSchema = z.object({
  slug: z.string().regex(slugPattern, 'Tylko małe litery, cyfry i myślniki'),
  name: z.string().min(1, 'Nazwa jest wymagana'),
  baseUrl: z.string().url('Nieprawidłowy URL').min(1),
  additionalRedirectUrls: z.string().optional(),
  supabaseBaseUrl: z.string().url('Nieprawidłowy URL').min(1),
  supabaseProjectId: z.string().min(1, 'ID projektu jest wymagane'),
  composeProjectName: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, 'Bezpieczna nazwa Docker'),
  dataRoot: z.string().min(1, 'Ścieżka danych jest wymagana'),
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

type ManifestForm = z.infer<typeof manifestSchema>;

const DEFAULTS: ManifestForm = {
  slug: '',
  name: '',
  baseUrl: '',
  additionalRedirectUrls: '',
  supabaseBaseUrl: '',
  supabaseProjectId: '',
  composeProjectName: '',
  dataRoot: './volumes',
  bindIp: '127.0.0.1',
  webPort: 8080,
  kongPort: 8000,
  studioPort: 3000,
  metaPort: 8081,
  appVersion: '0.1.0',
  gitSha: 'local',
  imageWeb: 'admincore-web:local',
  imageApi: 'admincore-api:local',
  imageFunctions: 'admincore-functions:local',
  disabledModules: '',
};

const buildYaml = (values: ManifestForm) => {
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
      webPort: values.webPort,
      kongPort: values.kongPort,
      studioPort: values.studioPort,
      metaPort: values.metaPort,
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
        ? values.disabledModules.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
    },
  };

  if (values.additionalRedirectUrls) {
    (data.app as Record<string, unknown>).additionalRedirectUrls =
      values.additionalRedirectUrls.split(',').map((s) => s.trim()).filter(Boolean);
  }

  return YAML.stringify(data, { lineWidth: 120 });
};

const downloadYaml = (yaml: string, slug: string) => {
  const blob = new Blob([yaml], { type: 'text/yaml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `instances/${slug}.instance.yaml`;
  a.click();
  URL.revokeObjectURL(url);
};

export default function NewInstancePage() {
  const [previewTab, setPreviewTab] = useState('yaml');

  const form = useForm<ManifestForm>({
    resolver: zodResolver(manifestSchema),
    defaultValues: DEFAULTS,
    mode: 'onChange',
  });

  const values = form.watch();
  const yamlOutput = useMemo(() => {
    try {
      return buildYaml(values as ManifestForm);
    } catch {
      return '# Nie można wygenerować YAML — sprawdź formularz';
    }
  }, [values]);

  const cliCommand = values.slug
    ? `npm run instance:provision -- --manifest instances/${values.slug}.instance.yaml`
    : 'npm run instance:provision -- --manifest instances/<app-slug>.instance.yaml';

  const isValid = form.formState.isValid && values.slug.length > 0;

  const copyToClipboard = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast.success('Skopiowano do schowka');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Nowa instancja</h1>
        <p className="text-muted-foreground">
          Kreator manifestu nowej aplikacji opartej na AdminCore.
          Po wygenerowaniu manifestu uruchom provisioning na docelowym VPS.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Konfiguracja instancji</CardTitle>
          <CardDescription>Wypełnij pola poniżej, aby wygenerować manifest nowej aplikacji.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Identity */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Identyfikacja</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="slug">Identyfikator (slug)</Label>
                <Input id="slug" placeholder="moja-aplikacja" {...form.register('slug')} />
                {form.formState.errors.slug && (
                  <p className="text-xs text-destructive">{form.formState.errors.slug.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="name">Nazwa aplikacji</Label>
                <Input id="name" placeholder="Moja Aplikacja" {...form.register('name')} />
                {form.formState.errors.name && (
                  <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
                )}
              </div>
            </div>
          </div>

          <Separator />

          {/* URLs */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">URL-e</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="baseUrl">Adres panelu admina</Label>
                <Input id="baseUrl" placeholder="https://admin.moja-aplikacja.pl" {...form.register('baseUrl')} />
                {form.formState.errors.baseUrl && (
                  <p className="text-xs text-destructive">{form.formState.errors.baseUrl.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="supabaseBaseUrl">Adres Supabase gateway</Label>
                <Input id="supabaseBaseUrl" placeholder="https://supabase.moja-aplikacja.pl" {...form.register('supabaseBaseUrl')} />
                {form.formState.errors.supabaseBaseUrl && (
                  <p className="text-xs text-destructive">{form.formState.errors.supabaseBaseUrl.message}</p>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="additionalRedirectUrls">Dodatkowe URL-e przekierowań (opcjonalne, CSV)</Label>
              <Input id="additionalRedirectUrls" placeholder="https://admin.moja-aplikacja.pl/dashboard" {...form.register('additionalRedirectUrls')} />
            </div>
          </div>

          <Separator />

          {/* Supabase */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Supabase</h3>
            <div className="space-y-2">
              <Label htmlFor="supabaseProjectId">ID projektu Supabase</Label>
              <Input id="supabaseProjectId" placeholder="moja-aplikacja" {...form.register('supabaseProjectId')} />
              {form.formState.errors.supabaseProjectId && (
                <p className="text-xs text-destructive">{form.formState.errors.supabaseProjectId.message}</p>
              )}
            </div>
          </div>

          <Separator />

          {/* Deploy */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Deploy</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="composeProjectName">Nazwa projektu Docker Compose</Label>
                <Input id="composeProjectName" placeholder="moja-aplikacja" {...form.register('composeProjectName')} />
                {form.formState.errors.composeProjectName && (
                  <p className="text-xs text-destructive">{form.formState.errors.composeProjectName.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="dataRoot">Katalog danych (DATA_ROOT)</Label>
                <Input id="dataRoot" placeholder="./volumes" {...form.register('dataRoot')} />
                {form.formState.errors.dataRoot && (
                  <p className="text-xs text-destructive">{form.formState.errors.dataRoot.message}</p>
                )}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-5">
              <div className="space-y-2">
                <Label htmlFor="bindIp">Bind IP</Label>
                <Input id="bindIp" placeholder="127.0.0.1" {...form.register('bindIp')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="webPort">Web port</Label>
                <Input id="webPort" type="number" {...form.register('webPort')} />
                {form.formState.errors.webPort && (
                  <p className="text-xs text-destructive">{form.formState.errors.webPort.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="kongPort">Kong port</Label>
                <Input id="kongPort" type="number" {...form.register('kongPort')} />
                {form.formState.errors.kongPort && (
                  <p className="text-xs text-destructive">{form.formState.errors.kongPort.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="studioPort">Studio port</Label>
                <Input id="studioPort" type="number" {...form.register('studioPort')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="metaPort">Meta port</Label>
                <Input id="metaPort" type="number" {...form.register('metaPort')} />
              </div>
            </div>
          </div>

          <Separator />

          {/* Version & Images */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Wersja i obrazy</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="appVersion">Wersja aplikacji</Label>
                <Input id="appVersion" placeholder="0.1.0" {...form.register('appVersion')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="gitSha">Git SHA</Label>
                <Input id="gitSha" placeholder="local" {...form.register('gitSha')} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="imageWeb">Obraz web</Label>
                <Input id="imageWeb" placeholder="admincore-web:local" {...form.register('imageWeb')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="imageApi">Obraz API</Label>
                <Input id="imageApi" placeholder="admincore-api:local" {...form.register('imageApi')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="imageFunctions">Obraz functions</Label>
                <Input id="imageFunctions" placeholder="admincore-functions:local" {...form.register('imageFunctions')} />
              </div>
            </div>
          </div>

          <Separator />

          {/* Modules */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Moduły</h3>
            <div className="space-y-2">
              <Label htmlFor="disabledModules">Wyłączone moduły (opcjonalne, CSV kluczy)</Label>
              <Input id="disabledModules" placeholder="payments, api_admin" {...form.register('disabledModules')} />
              <p className="text-xs text-muted-foreground">
                Klucze: payments, payments_admin, api_admin, ai_admin, webhooks_admin, analytics_admin, widgetlab_admin
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Preview */}
      <Card>
        <CardHeader>
          <CardTitle>Podgląd manifestu</CardTitle>
          <CardDescription>
            Sprawdź wygenerowany YAML przed pobraniem. Manifest nie zawiera sekretów — są generowane na VPS.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={previewTab} onValueChange={setPreviewTab}>
            <TabsList className="mb-4">
              <TabsTrigger value="yaml"><FileJson className="h-4 w-4 mr-1" />YAML</TabsTrigger>
              <TabsTrigger value="cli"><Terminal className="h-4 w-4 mr-1" />Komenda CLI</TabsTrigger>
            </TabsList>

            <TabsContent value="yaml">
              <div className="relative">
                <pre className="rounded-lg bg-muted p-4 text-xs overflow-x-auto max-h-96">{yamlOutput}</pre>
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
                <pre className="rounded-lg bg-muted p-4 text-xs">{cliCommand}</pre>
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

          <div className="flex gap-2 mt-4">
            <Button
              disabled={!isValid}
              onClick={() => downloadYaml(yamlOutput, values.slug)}
            >
              <Download className="h-4 w-4 mr-1" />
              Pobierz manifest
            </Button>
            <Button
              variant="outline"
              disabled={!isValid || !values.slug}
              onClick={() => copyToClipboard(cliCommand)}
            >
              <Terminal className="h-4 w-4 mr-1" />
              Kopiuj komendę
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* How-to */}
      <Card>
        <CardHeader>
          <CardTitle>Instrukcja</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <ol className="list-decimal list-inside space-y-1">
            <li>Wypełnij formularz i pobierz plik manifestu (<code>.instance.yaml</code>).</li>
            <li>Przenieś plik do katalogu <code>instances/</code> w checkoutcie AdminCore na docelowym VPS.</li>
            <li>Uruchom provisioning: <code>{cliCommand}</code></li>
            <li>Po zakończeniu otwórz przeglądarkę na <code>{values.baseUrl || 'https://...'}</code>.</li>
            <li>Jeśli factory zwróci <code>needs_setup</code>, przejdź przez <code>/setup</code>, aby utworzyć pierwszego super_admina.</li>
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
