import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { SetupStepper, type StepDef } from "@/components/SetupStepper";
import { Cloud, Server, ArrowRight, ArrowLeft, CheckCircle2, AlertTriangle, Loader2, XCircle } from "lucide-react";

const MIGRATION_STEPS: StepDef[] = [
  { id: "target-type", label: "Typ docelowy" },
  { id: "connection", label: "Połączenie" },
  { id: "test", label: "Test" },
  { id: "preview", label: "Podgląd" },
  { id: "confirm", label: "Potwierdzenie" },
  { id: "status", label: "Status" },
];

type TargetType = "cloud" | "selfhosted" | null;

export function DatabaseMigrationTab() {
  const [step, setStep] = useState(0);
  const [targetType, setTargetType] = useState<TargetType>(null);
  const [url, setUrl] = useState("");
  const [serviceKey, setServiceKey] = useState("");
  const [testResult, setTestResult] = useState<"idle" | "testing" | "success" | "error">("idle");
  const [tables, setTables] = useState<{ name: string; checked: boolean }[]>([]);
  const [showConfirm, setShowConfirm] = useState(false);
  const [migrationStatus, setMigrationStatus] = useState<"idle" | "running" | "succeeded" | "failed">("idle");

  function canProceed(): boolean {
    switch (step) {
      case 0: return targetType !== null;
      case 1: return url.length > 0 && serviceKey.length > 0;
      case 2: return testResult === "success";
      case 3: return tables.some((t) => t.checked);
      default: return false;
    }
  }

  function handleTestConnection() {
    setTestResult("testing");
    // Placeholder — w przyszłości wywołanie edge function
    setTimeout(() => {
      setTestResult("success");
      setTables([
        { name: "profiles", checked: true },
        { name: "user_roles", checked: true },
        { name: "permissions", checked: true },
        { name: "role_permissions", checked: true },
        { name: "groups", checked: true },
        { name: "user_groups", checked: true },
        { name: "app_settings", checked: true },
        { name: "branding_settings", checked: true },
        { name: "notifications", checked: true },
        { name: "audit_logs", checked: true },
      ]);
    }, 1500);
  }

  function handleStartMigration() {
    setShowConfirm(false);
    setStep(5);
    setMigrationStatus("running");
    // Placeholder
    setTimeout(() => setMigrationStatus("succeeded"), 3000);
  }

  function renderStep() {
    switch (step) {
      case 0:
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Wybierz typ docelowej bazy</h3>
            <p className="text-sm text-muted-foreground">Dokąd chcesz przenieść dane?</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${targetType === "cloud" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => setTargetType("cloud")}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Cloud className="h-6 w-6 text-primary" /></div>
                    <div>
                      <CardTitle className="text-base">Supabase Cloud</CardTitle>
                      <CardDescription>Zarządzany projekt Supabase (hosted)</CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${targetType === "selfhosted" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => setTargetType("selfhosted")}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Server className="h-6 w-6 text-primary" /></div>
                    <div>
                      <CardTitle className="text-base">Supabase Self-hosted</CardTitle>
                      <CardDescription>Własna instancja Supabase</CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>
            </div>
          </div>
        );

      case 1:
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Konfiguracja połączenia docelowego</h3>
            <p className="text-sm text-muted-foreground">
              {targetType === "cloud"
                ? "Podaj dane projektu Supabase Cloud."
                : "Podaj dane instancji self-hosted Supabase."}
            </p>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Supabase URL</Label>
                <Input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={targetType === "cloud" ? "https://xyz.supabase.co" : "https://supabase.my-server.com"}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Service Role Key</Label>
                <Input type="password" value={serviceKey} onChange={(e) => setServiceKey(e.target.value)} placeholder="eyJ..." />
              </div>
            </div>
          </div>
        );

      case 2:
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Test połączenia</h3>
            <p className="text-sm text-muted-foreground">Sprawdź czy połączenie z docelową bazą jest poprawne.</p>
            <div className="flex flex-col items-center gap-4 py-6">
              {testResult === "idle" && (
                <Button onClick={handleTestConnection}>Testuj połączenie</Button>
              )}
              {testResult === "testing" && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Testowanie połączenia…</span>
                </div>
              )}
              {testResult === "success" && (
                <div className="flex items-center gap-2 text-primary">
                  <CheckCircle2 className="h-5 w-5" />
                  <span className="font-medium">Połączenie nawiązane pomyślnie</span>
                </div>
              )}
              {testResult === "error" && (
                <div className="space-y-3 text-center">
                  <div className="flex items-center gap-2 text-destructive justify-center">
                    <XCircle className="h-5 w-5" />
                    <span className="font-medium">Nie udało się połączyć</span>
                  </div>
                  <Button variant="outline" onClick={() => { setTestResult("idle"); }}>Spróbuj ponownie</Button>
                </div>
              )}
            </div>
          </div>
        );

      case 3:
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Podgląd migracji</h3>
            <p className="text-sm text-muted-foreground">Wybierz tabele, które mają zostać przeniesione.</p>
            <div className="border rounded-lg divide-y max-h-64 overflow-y-auto">
              {tables.map((t, idx) => (
                <label key={t.name} className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-muted/50">
                  <Checkbox
                    checked={t.checked}
                    onCheckedChange={(checked) => {
                      const next = [...tables];
                      next[idx] = { ...next[idx], checked: !!checked };
                      setTables(next);
                    }}
                  />
                  <span className="text-sm font-mono">{t.name}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Zaznaczono {tables.filter((t) => t.checked).length} z {tables.length} tabel
            </p>
          </div>
        );

      case 4:
        return (
          <div className="space-y-4">
            <Card className="border-destructive/50">
              <CardContent className="flex items-start gap-3 pt-4">
                <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-sm text-destructive">Potwierdzenie migracji</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Migracja przeniesie {tables.filter((t) => t.checked).length} tabel do docelowej bazy{" "}
                    {targetType === "cloud" ? "Supabase Cloud" : "Supabase Self-hosted"}.
                    Ta operacja może nadpisać istniejące dane w bazie docelowej.
                  </p>
                </div>
              </CardContent>
            </Card>
            <div className="flex justify-end">
              <Button variant="destructive" onClick={() => setShowConfirm(true)}>
                Rozpocznij migrację
              </Button>
            </div>
          </div>
        );

      case 5:
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Status migracji</h3>
            <div className="flex items-center gap-3 py-4">
              {migrationStatus === "running" && (
                <>
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <span className="text-muted-foreground">Migracja w toku…</span>
                </>
              )}
              {migrationStatus === "succeeded" && (
                <>
                  <CheckCircle2 className="h-5 w-5 text-primary" />
                  <span className="font-medium text-primary">Migracja zakończona pomyślnie</span>
                </>
              )}
              {migrationStatus === "failed" && (
                <>
                  <XCircle className="h-5 w-5 text-destructive" />
                  <span className="font-medium text-destructive">Migracja nie powiodła się</span>
                </>
              )}
            </div>
            <div className="flex gap-2">
              <Badge variant={migrationStatus === "succeeded" ? "default" : migrationStatus === "failed" ? "destructive" : "secondary"}>
                {migrationStatus === "running" ? "W toku" : migrationStatus === "succeeded" ? "Zakończona" : migrationStatus === "failed" ? "Błąd" : "Oczekuje"}
              </Badge>
            </div>
          </div>
        );
    }
  }

  return (
    <div className="space-y-6">
      <SetupStepper steps={MIGRATION_STEPS} currentStep={step} />

      <Card>
        <CardContent className="pt-6">
          {renderStep()}

          {step < 5 && (
            <div className="flex justify-between mt-6 pt-4 border-t">
              <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={step === 0}>
                <ArrowLeft className="mr-2 h-4 w-4" /> Wstecz
              </Button>
              {step < 4 ? (
                <Button onClick={() => setStep((s) => s + 1)} disabled={!canProceed()}>
                  Dalej <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Rozpocząć migrację?"
        description="Dane zostaną skopiowane do docelowej bazy danych. Istniejące rekordy mogą zostać nadpisane."
        onConfirm={handleStartMigration}
        confirmLabel="Migruj"
      />
    </div>
  );
}
