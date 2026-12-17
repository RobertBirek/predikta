import { useMemo } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Info, Link2, Server, Users, GitBranch, Shield, Globe, Flag, Layers } from "lucide-react";
import { PageHeader } from "@/features/shared/ui/PageHeader";

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? "1.2.0";

const CHANGELOG = [
  {
    version: "1.2.0",
    date: "2026-04",
    items: [
      "Audit trail na stronach ustawień krytycznych",
      "Powiadomienia in-app dla adminów przy zmianach krytycznych",
      "Wzmocnione ostrzeżenia i confirm dialogi",
      "Dopracowanie UX formularzy settings",
    ],
  },
  {
    version: "1.1.0",
    date: "2026-03",
    items: [
      "Matryca ról i uprawnień",
      "Moduły systemowe z przełącznikami",
      "Branding z motywami kolorystycznymi",
      "Webhooks z logami dostarczeń",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-02",
    items: [
      "MVP fundamentu administracyjnego",
      "Auth z Google OAuth i MFA/TOTP",
      "Zarządzanie użytkownikami, grupami, rolami",
      "SMTP, szablony email, maintenance mode",
    ],
  },
];

const SYSTEM_LINKS = [
  { label: "Dokumentacja API", href: "/API.md" },
  { label: "Security", href: "/SECURITY.md" },
  { label: "UX/UI Guidelines", href: "/UX_UI_GUIDELINES.md" },
];

const ARCHITECTURE_MODULES = [
  { icon: Users, label: "Użytkownicy i Role", status: "active" as const },
  { icon: Shield, label: "Uprawnienia (RBAC)", status: "active" as const },
  { icon: Layers, label: "Moduły systemowe", status: "active" as const },
  { icon: Globe, label: "Workspaces (multi-tenant)", status: "planned" as const },
  { icon: Flag, label: "Feature Flags", status: "planned" as const },
];

export default function AboutPage() {
  const envData = useMemo(
    () => ({
      mode: import.meta.env.MODE,
      baseUrl: import.meta.env.BASE_URL,
    }),
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader title="O aplikacji" description="Wersja, architektura i historia zmian" />

      {/* Build info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Info className="h-5 w-5" /> Informacje o buildzie
          </CardTitle>
        </CardHeader>
        <CardContent className="grid md:grid-cols-3 gap-4 text-sm">
          <div>
            <p className="text-muted-foreground text-xs mb-1">Wersja</p>
            <p className="font-mono font-semibold text-lg">{APP_VERSION}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs mb-1">Tryb</p>
            <Badge variant="outline" className="text-sm">
              {envData.mode}
            </Badge>
          </div>
          <div>
            <p className="text-muted-foreground text-xs mb-1">Base URL</p>
            <p className="font-mono">{envData.baseUrl}</p>
          </div>
        </CardContent>
      </Card>

      {/* Architecture modules */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="h-5 w-5" /> Architektura modułowa
          </CardTitle>
          <CardDescription>Przegląd modułów systemu i ich statusu wdrożenia</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {ARCHITECTURE_MODULES.map((mod) => (
              <div key={mod.label} className="flex items-center justify-between rounded-md border p-3">
                <div className="flex items-center gap-3">
                  <mod.icon className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">{mod.label}</span>
                </div>
                <Badge variant={mod.status === "active" ? "default" : "outline"}>
                  {mod.status === "active" ? "Aktywny" : "Planowany"}
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Changelog */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GitBranch className="h-5 w-5" /> Historia zmian
          </CardTitle>
          <CardDescription>Najważniejsze zmiany w kolejnych wersjach systemu</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {CHANGELOG.map((release, idx) => (
            <div key={release.version}>
              <div className="flex items-center gap-3 mb-2">
                <Badge variant={idx === 0 ? "default" : "secondary"} className="font-mono">
                  v{release.version}
                </Badge>
                <span className="text-sm text-muted-foreground">{release.date}</span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground ml-2">
                {release.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              {idx < CHANGELOG.length - 1 && <Separator className="mt-4" />}
            </div>
          ))}
        </CardContent>
      </Card>

      {/* System links */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="h-5 w-5" /> Linki systemowe
          </CardTitle>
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
