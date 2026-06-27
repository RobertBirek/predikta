import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Settings, ShieldCheck, Server, KeyRound, Layers3, DatabaseZap } from "lucide-react";

export default function DrawsSettingsPage() {
  return (
    <div className="space-y-4">
      <PageHeader
        title="Ustawienia losowań"
        description="Operacyjne informacje o konfiguracji backendowej modułu losowań."
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm font-medium mb-2">
            <Layers3 className="h-4 w-4" />
            Coverage Etapu 1
          </div>
          <p className="text-sm text-muted-foreground">
            Etap 1 obejmuje 10 gier liczbowych oraz osobne datasety dla wyników i wygranych, w tym jackpoty i największe
            wygrane.
          </p>
        </div>

        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm font-medium mb-2">
            <Settings className="h-4 w-4" />
            Konfiguracja
          </div>
          <p className="text-sm text-muted-foreground">
            Moduł korzysta z backendowego `LOTTO_API_BASE_URL` i `LOTTO_API_KEY`.
          </p>
        </div>

        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm font-medium mb-2">
            <DatabaseZap className="h-4 w-4" />
            Zakres danych
          </div>
          <p className="text-sm text-muted-foreground">
            Panel opisuje coverage rdzenia OpenAPI. Katalogi i lokalizacje są poza tym planem, tak samo jak dalsze prace
            nad Analytics Lab.
          </p>
        </div>

        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm font-medium mb-2">
            <ShieldCheck className="h-4 w-4" />
            Dostęp
          </div>
          <p className="text-sm text-muted-foreground">
            Sekret API nie jest pokazywany w UI. Ten ekran prezentuje opis operacyjny i zakres coverage, bez podglądu
            wrażliwych danych runtime.
          </p>
        </div>

        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm font-medium mb-2">
            <Server className="h-4 w-4" />
            Środowisko
          </div>
          <p className="text-sm text-muted-foreground">
            Ustawienia źródła danych edytuj w `deploy/.env`, a nie w aplikacji.
          </p>
        </div>

        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm font-medium mb-2">
            <KeyRound className="h-4 w-4" />
            Bezpieczeństwo
          </div>
          <p className="text-sm text-muted-foreground">
            Operacje importu i synchronizacji wymagają oddzielnych permissionów `draws.*`.
          </p>
        </div>
      </div>
    </div>
  );
}
