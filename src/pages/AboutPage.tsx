import { useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Info, Link2, Server, Sparkles, Users } from 'lucide-react';

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? '1.2.0';

const SYSTEM_LINKS = [
  { label: 'Dokumentacja API', href: '/API.md' },
  { label: 'Security', href: '/SECURITY.md' },
  { label: 'UX/UI Guidelines', href: '/UX_UI_GUIDELINES.md' },
];

export default function AboutPage() {
  const envData = useMemo(() => {
    return {
      mode: import.meta.env.MODE,
      baseUrl: import.meta.env.BASE_URL,
      supabaseUrl: import.meta.env.VITE_SUPABASE_URL ?? 'Nie skonfigurowano',
    };
  }, []);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">O aplikacji</h1>
        <p className="text-muted-foreground text-sm">Wersja, środowisko i informacje platformowe</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Info className="h-5 w-5" /> Informacje o buildzie</CardTitle>
        </CardHeader>
        <CardContent className="grid md:grid-cols-2 gap-4 text-sm">
          <p><span className="text-muted-foreground">Wersja:</span> <span className="font-mono">{APP_VERSION}</span></p>
          <p><span className="text-muted-foreground">Tryb:</span> <Badge variant="outline">{envData.mode}</Badge></p>
          <p><span className="text-muted-foreground">Base URL:</span> <span className="font-mono">{envData.baseUrl}</span></p>
          <p><span className="text-muted-foreground">Supabase:</span> <span className="font-mono text-xs break-all">{envData.supabaseUrl}</span></p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" /> Placeholder: Workspaces / Multi-tenant</CardTitle>
          <CardDescription>Aktualny MVP działa single-tenant. Model danych jest przygotowany pod rozszerzenie.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Dodano techniczny placeholder tabel: <span className="font-mono">workspaces</span> i <span className="font-mono">workspace_memberships</span>,
          bez wymuszania zmian w aktualnych przepływach MVP.
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" /> Placeholder: Feature Flags</CardTitle>
          <CardDescription>Flagi są gotowe do stopniowego rolloutu funkcji bez przebudowy rdzenia.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Warstwa <span className="font-mono">feature_flags</span> została dodana jako placeholder architektoniczny dla przyszłych modułów.
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Server className="h-5 w-5" /> Linki systemowe</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {SYSTEM_LINKS.map((link, index) => (
            <div key={link.href}>
              <a href={link.href} className="text-sm inline-flex items-center gap-2 text-primary hover:underline">
                <Link2 className="h-4 w-4" /> {link.label}
              </a>
              {index < SYSTEM_LINKS.length - 1 && <Separator className="mt-3" />}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
