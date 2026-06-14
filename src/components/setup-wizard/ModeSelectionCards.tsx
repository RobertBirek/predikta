import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Building2, Upload, Link } from "lucide-react";
import type { InstallMode } from "@/hooks/useSetupWizard";

type ModeSelectionCardsProps = {
  installMode: InstallMode;
  onSelect: (mode: InstallMode) => void;
};

export default function ModeSelectionCards({ installMode, onSelect }: ModeSelectionCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-3">
      {[
        { mode: "new" as const, icon: Building2, title: "Nowa instalacja", desc: "Skonfiguruj aplikację od zera z nową bazą danych" },
        { mode: "restore" as const, icon: Upload, title: "Przywróć z backupu", desc: "Odtwórz aplikację z wcześniejszego eksportu danych" },
        { mode: "connect" as const, icon: Link, title: "Podłącz istniejącą bazę", desc: "Podłącz się do bazy, która już zawiera dane aplikacji" },
      ].map(({ mode, icon: Icon, title, desc }) => (
        <Card
          key={mode}
          className={`cursor-pointer transition-all hover:border-primary ${installMode === mode ? "border-primary ring-2 ring-primary/20" : ""}`}
          onClick={() => onSelect(mode)}
        >
          <CardHeader className="py-4">
            <div className="flex items-center gap-4">
              <div className="p-2.5 rounded-lg bg-primary/10 shrink-0"><Icon className="h-5 w-5 text-primary" /></div>
              <div className="flex-1 min-w-0">
                <CardTitle className="text-sm font-semibold">{title}</CardTitle>
                <CardDescription className="text-xs mt-0.5">{desc}</CardDescription>
              </div>
            </div>
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}
