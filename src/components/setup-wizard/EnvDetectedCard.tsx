import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Cloud, ArrowRight, Loader2 } from "lucide-react";

type EnvDetectedCardProps = {
  envDetected: boolean;
  envChecking: boolean;
  envCheckResult: "ok" | "failed" | null;
  envUrl: string | null;
  onUseConnection: () => void;
};

export default function EnvDetectedCard({ envDetected, envChecking, envCheckResult, envUrl, onUseConnection }: EnvDetectedCardProps) {
  if (!envDetected) return null;

  return (
    <Card className={`border-2 ${envCheckResult === "ok" ? "border-primary bg-primary/5" : envCheckResult === "failed" ? "border-destructive/50 bg-destructive/5" : "border-muted"}`}>
      <CardHeader className="py-3 pb-1">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${envCheckResult === "ok" ? "bg-primary/10" : "bg-muted"}`}>
            <Cloud className={`h-5 w-5 ${envCheckResult === "ok" ? "text-primary" : "text-muted-foreground"}`} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <CardTitle className="text-sm font-semibold">Wykryto aktywne połączenie</CardTitle>
              {envChecking && <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1"><Loader2 className="h-3 w-3 animate-spin" />Sprawdzanie…</Badge>}
              {envCheckResult === "ok" && <Badge className="text-[10px] px-1.5 py-0 bg-emerald-600 hover:bg-emerald-600 text-white border-transparent">Połączono</Badge>}
              {envCheckResult === "failed" && <Badge variant="destructive" className="text-[10px] px-1.5 py-0">Błąd połączenia</Badge>}
            </div>
            <CardDescription className="text-xs mt-0.5">
              {envUrl?.includes(".supabase.co") ? "Supabase Cloud" : "Supabase Self-hosted"} — <span className="font-mono">{envUrl?.replace("https://", "").replace("http://", "")}</span>
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      {envCheckResult === "ok" && (
        <CardContent className="pt-2 pb-3">
          <p className="text-xs text-muted-foreground mb-2">
            Połączenie jest w pełni skonfigurowane — przejdź do wyboru źródła danych.
          </p>
          <Button size="sm" onClick={onUseConnection} className="w-full">
            Użyj tego połączenia <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </CardContent>
      )}
      {envCheckResult === "failed" && (
        <CardContent className="pt-2 pb-3">
          <p className="text-xs text-destructive">
            Nie udało się połączyć z wykrytym Supabase. Skonfiguruj połączenie ręcznie.
          </p>
        </CardContent>
      )}
    </Card>
  );
}
