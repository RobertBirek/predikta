import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, XCircle } from "lucide-react";

type ConnectionTestProps = {
  connectionTested: boolean;
  testingConnection: boolean;
  testError: string | null;
  onTest: () => void;
  onRetry: () => void;
};

export default function ConnectionTest({ connectionTested, testingConnection, testError, onTest, onRetry }: ConnectionTestProps) {
  return (
    <div className="flex flex-col items-center gap-4 py-8">
      {!connectionTested && !testingConnection && !testError && (
        <Button onClick={onTest} size="lg">Testuj połączenie</Button>
      )}
      {testingConnection && (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Testowanie połączenia…</span>
        </div>
      )}
      {connectionTested && (
        <div className="flex items-center gap-2 text-primary">
          <CheckCircle2 className="h-6 w-6" />
          <span className="font-semibold">Połączenie nawiązane pomyślnie</span>
        </div>
      )}
      {testError && (
        <div className="space-y-3 text-center">
          <div className="flex items-center gap-2 text-destructive justify-center">
            <XCircle className="h-5 w-5" />
            <span className="font-medium">{testError}</span>
          </div>
          <Button variant="outline" onClick={onRetry}>
            Spróbuj ponownie
          </Button>
        </div>
      )}
    </div>
  );
}
