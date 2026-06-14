import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

type SetupProgressProps = {
  progress: number;
  logs: string[];
  executing: boolean;
  initError: string | null;
  onGoBack: () => void;
};

export default function SetupProgress({ progress, logs, executing, initError, onGoBack }: SetupProgressProps) {
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-foreground">
        {progress === 100 ? "Instalacja zakończona" : initError ? "Błąd instalacji" : "Wykonywanie instalacji"}
      </h2>
      <Progress value={progress} className="h-2" />
      <div className="bg-muted rounded-lg p-4 max-h-64 overflow-y-auto space-y-1 font-mono text-xs">
        {logs.map((log, i) => (
          <div key={i} className={log.startsWith("Błąd:") ? "text-destructive" : "text-muted-foreground"}>{log}</div>
        ))}
      </div>
      {progress === 100 && (
        <p className="text-sm text-primary font-medium">Przekierowanie do logowania za 3 sekundy...</p>
      )}
      {initError && !executing && (
        <div className="flex justify-start pt-2 border-t">
          <Button variant="outline" onClick={onGoBack}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Wróć i popraw konfigurację
          </Button>
        </div>
      )}
    </div>
  );
}
