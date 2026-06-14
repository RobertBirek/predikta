import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Cloud, Server } from "lucide-react";
import type { SupabaseType } from "@/hooks/useSetupWizard";

type SupabaseTypeSelectionProps = {
  sbType: SupabaseType;
  onSelect: (type: SupabaseType) => void;
};

export default function SupabaseTypeSelection({ sbType, onSelect }: SupabaseTypeSelectionProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Card
        className={`cursor-pointer transition-all hover:border-primary ${sbType === "cloud" ? "border-primary ring-2 ring-primary/20" : ""}`}
        onClick={() => onSelect("cloud")}
      >
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10"><Cloud className="h-6 w-6 text-primary" /></div>
            <div>
              <CardTitle className="text-base">Supabase Cloud</CardTitle>
              <CardDescription>Zarządzany projekt Supabase (hosted). Najprostszy sposób na start.</CardDescription>
            </div>
          </div>
        </CardHeader>
      </Card>
      <Card
        className={`cursor-pointer transition-all hover:border-primary ${sbType === "selfhosted" ? "border-primary ring-2 ring-primary/20" : ""}`}
        onClick={() => onSelect("selfhosted")}
      >
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10"><Server className="h-6 w-6 text-primary" /></div>
            <div>
              <CardTitle className="text-base">Supabase Self-hosted</CardTitle>
              <CardDescription>Własna instancja Supabase. Pełna kontrola nad infrastrukturą.</CardDescription>
            </div>
          </div>
        </CardHeader>
      </Card>
    </div>
  );
}
