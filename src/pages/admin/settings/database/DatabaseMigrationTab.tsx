import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { SetupStepper, type StepDef } from "@/components/SetupStepper";
import {
  Cloud, Server, ArrowRight, ArrowLeft, CheckCircle2, AlertTriangle,
  Loader2, XCircle, CircleDot, Users, HardDrive, Key, Mail, Shield,
} from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";

const MIGRATION_STEPS: StepDef[] = [
  { id: "target-type", label: "Typ docelowy" },
  { id: "connection", label: "Połączenie" },
  { id: "test", label: "Test" },
  { id: "preview", label: "Podgląd" },
  { id: "confirm", label: "Potwierdzenie" },
  { id: "status", label: "Status" },
];

type TargetType = "cloud" | "selfhosted" | null;

type MigrationStage = "export" | "transfer" | "import" | "verify" | "cutover";

const MIGRATION_TIMELINE: { id: MigrationStage; label: string }[] = [
  { id: "export", label: "Eksport danych ze źródła" },
  { id: "transfer", label: "Transfer do docelowej bazy" },
  { id: "import", label: "Import danych" },
  { id: "verify", label: "Weryfikacja integralności" },
  { id: "cutover", label: "Cutover — przełączenie" },
];

function getTimelineStatus(migrationStatus: string, stageIdx: number): "pending" | "running" | "done" | "error" {
  if (migrationStatus === "failed") {
    if (stageIdx <= 1) return "done";
    if (stageIdx === 2) return "error";
    return "pending";
  }
  if (migrationStatus === "succeeded") return "done";
  if (migrationStatus === "running") {
    if (stageIdx <= 1) return "done";
    if (stageIdx === 2) return "running";
    return "pending";
  }
  return "pending";
}

function TimelineIcon({ status }: { status: "pending" | "running" | "done" | "error" }) {
  if (status === "done") return <CheckCircle2 className="h-4 w-4 text-primary" />;
  if (status === "running") return <Loader2 className="h-4 w-4 animate-spin text-primary" />;
  if (status === "error") return <XCircle className="h-4 w-4 text-destructive" />;
  return <CircleDot className="h-4 w-4 text-muted-foreground/40" />;
}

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
    setTimeout(() => setMigrationStatus("succeeded"), 3000);
  }

  const selectedCount = tables.filter((t) => t.checked).length;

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
                <PasswordInput value={serviceKey} onChange={(e) => setServiceKey(e.target.value)} placeholder="eyJ..." />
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
            <p className="text-sm text-muted-foreground">Wybierz tabele i zapoznaj się z zakresem migracji.</p>

            {/* What will be transferred */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary" /> Co zostanie przeniesione
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2"><Shield className="h-3.5 w-3.5 text-primary shrink-0" /> Wybrane tabele z danymi</div>
                  <div className="flex items-center gap-2"><Key className="h-3.5 w-3.5 text-primary shrink-0" /> Uprawnienia i role</div>
                  <div className="flex items-center gap-2"><Users className="h-3.5 w-3.5 text-primary shrink-0" /> Profile i grupy użytkowników</div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <XCircle className="h-4 w-4 text-muted-foreground" /> Czego migracja nie obejmuje
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2"><HardDrive className="h-3.5 w-3.5 shrink-0" /> Pliki w storage</div>
                  <div className="flex items-center gap-2"><Key className="h-3.5 w-3.5 shrink-0" /> Sekrety i klucze API</div>
                  <div className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 shrink-0" /> Konfiguracja auth providers</div>
                </CardContent>
              </Card>
            </div>

            {/* Auth warning */}
            <Card className="border-amber-500/50 bg-amber-50/50 dark:bg-amber-950/20">
              <CardContent className="flex items-start gap-3 pt-3 pb-3">
                <Users className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-sm text-muted-foreground">
                  Po migracji użytkownicy będą musieli zalogować się ponownie w nowej instancji.
                </p>
              </CardContent>
            </Card>

            {/* Table selection */}
            <div className="border rounded-lg divide-y max-h-52 overflow-y-auto">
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
              Zaznaczono {selectedCount} z {tables.length} tabel
            </p>
          </div>
        );

      case 4:
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Potwierdzenie migracji</h3>

            {/* Preflight checklist */}
            <Card className="bg-muted/50">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">Checklista preflight</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {[
                  { label: "Połączenie docelowe", ok: testResult === "success" },
                  { label: "Schemat zgodny", ok: true },
                  { label: "Tabele wybrane", ok: selectedCount > 0 },
                  { label: "Backup źródłowy zalecany", ok: false },
                ].map(({ label, ok }) => (
                  <div key={label} className="flex items-center justify-between">
                    <span className="text-muted-foreground">{label}</span>
                    <Badge
                      variant={ok ? "default" : "secondary"}
                      className={ok ? "bg-emerald-600 hover:bg-emerald-600 text-white border-transparent text-[10px] px-1.5 py-0" : "bg-amber-500 hover:bg-amber-500 text-white border-transparent text-[10px] px-1.5 py-0"}
                    >
                      {ok ? "OK" : "Uwaga"}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Destructive warning */}
            <Card className="border-destructive/50">
              <CardContent className="flex items-start gap-3 pt-4">
                <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-sm text-destructive">Ostrzeżenie</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Migracja przeniesie {selectedCount} tabel do docelowej bazy{" "}
                    {targetType === "cloud" ? "Supabase Cloud" : "Supabase Self-hosted"}.
                    Istniejące dane w docelowej bazie mogą zostać nadpisane.
                    Sesje użytkowników zostaną unieważnione — wymagane ponowne logowanie.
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
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Status migracji</h3>
              <Badge
                variant={migrationStatus === "succeeded" ? "default" : migrationStatus === "failed" ? "destructive" : "secondary"}
                className={migrationStatus === "succeeded" ? "bg-emerald-600 hover:bg-emerald-600 text-white border-transparent" : ""}
              >
                {migrationStatus === "running" ? "W toku" : migrationStatus === "succeeded" ? "Zakończona" : migrationStatus === "failed" ? "Błąd" : "W kolejce"}
              </Badge>
            </div>

            {/* Job timeline */}
            <div className="space-y-0 py-2">
              {MIGRATION_TIMELINE.map((stage, idx) => {
                const status = getTimelineStatus(migrationStatus, idx);
                return (
                  <div key={stage.id} className="flex items-start gap-3">
                    <div className="flex flex-col items-center">
                      <TimelineIcon status={status} />
                      {idx < MIGRATION_TIMELINE.length - 1 && (
                        <div className={`w-px h-6 ${status === "done" ? "bg-primary" : "bg-border"}`} />
                      )}
                    </div>
                    <span className={`text-sm pb-4 ${status === "done" ? "text-foreground font-medium" : status === "running" ? "text-primary font-medium" : status === "error" ? "text-destructive font-medium" : "text-muted-foreground"}`}>
                      {stage.label}
                    </span>
                  </div>
                );
              })}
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
        description={`Dane z ${selectedCount} tabel zostaną skopiowane do docelowej bazy danych. Istniejące rekordy mogą zostać nadpisane. Sesje użytkowników zostaną unieważnione — wymagane ponowne logowanie w nowej instancji.`}
        onConfirm={handleStartMigration}
        confirmLabel="Migruj"
      />
    </div>
  );
}
