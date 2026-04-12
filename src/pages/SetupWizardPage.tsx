import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Database, Cloud, Server, ArrowRight, ArrowLeft, CheckCircle2, Upload, Building2, Shield, Loader2 } from "lucide-react";

type InstallMode = "new" | "restore" | null;
type DbType = "current" | "postgres" | "supabase" | null;

export default function SetupWizardPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [installMode, setInstallMode] = useState<InstallMode>(null);
  const [dbType, setDbType] = useState<DbType>(null);

  // Postgres fields
  const [pgHost, setPgHost] = useState("");
  const [pgPort, setPgPort] = useState("5432");
  const [pgDatabase, setPgDatabase] = useState("");
  const [pgUsername, setPgUsername] = useState("");
  const [pgPassword, setPgPassword] = useState("");
  const [pgSsl, setPgSsl] = useState("prefer");

  // Supabase fields
  const [sbUrl, setSbUrl] = useState("");
  const [sbServiceKey, setSbServiceKey] = useState("");

  // Company
  const [companyName, setCompanyName] = useState("");

  // Admin
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  // Restore
  const [backupFile, setBackupFile] = useState<File | null>(null);

  // Execution
  const [executing, setExecuting] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [connectionTested, setConnectionTested] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);

  const totalSteps = installMode === "restore" ? 5 : 5;

  async function testConnection() {
    // Client-side validation first
    if (dbType === "postgres" && (!pgHost || !pgDatabase || !pgUsername)) {
      toast.error("Wypełnij wymagane pola: host, nazwa bazy, użytkownik");
      return;
    }
    if (dbType === "supabase" && (!sbUrl || !sbServiceKey)) {
      toast.error("Wypełnij wymagane pola: URL i Service Role Key");
      return;
    }

    setTestingConnection(true);
    try {
      const payload: Record<string, unknown> = { action: "test-connection", db_type: dbType };
      if (dbType === "postgres") {
        Object.assign(payload, { host: pgHost, port: parseInt(pgPort), database: pgDatabase, username: pgUsername, password: pgPassword, ssl: pgSsl });
      } else {
        Object.assign(payload, { supabase_url: sbUrl, service_role_key: sbServiceKey });
      }

      const { data, error } = await supabase.functions.invoke("db-management", { body: payload });
      if (error) {
        // Try to extract error message from FunctionsHttpError
        let msg = "Test połączenia nieudany";
        try {
          const ctx = await (error as any).context?.json?.();
          if (ctx?.error) msg = ctx.error;
        } catch {
          if (data?.error) msg = data.error;
          else if (error.message) msg = error.message;
        }
        toast.error(msg);
        setConnectionTested(false);
      } else if (!data?.success) {
        toast.error(data?.error || "Test połączenia nieudany");
        setConnectionTested(false);
      } else {
        toast.success(data.message);
        setConnectionTested(true);
      }
    } catch {
      toast.error("Błąd podczas testowania połączenia");
    } finally {
      setTestingConnection(false);
    }
  }

  async function executeSetup() {
    setExecuting(true);
    setLogs([]);
    setProgress(10);

    try {
      // Step 1: Create admin account
      setLogs((l) => [...l, "Tworzenie konta super_admin..."]);
      setProgress(20);

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: adminEmail,
        password: adminPassword,
        options: { data: { first_name: "Admin", last_name: "" } },
      });

      if (signUpError) {
        setLogs((l) => [...l, `❌ Błąd tworzenia konta: ${signUpError.message}`]);
        setExecuting(false);
        return;
      }

      setLogs((l) => [...l, "✅ Konto utworzone."]);
      setProgress(40);

      // Step 2: Seed or restore
      if (installMode === "restore" && backupFile) {
        setLogs((l) => [...l, "Wczytywanie backupu..."]);
        const text = await backupFile.text();
        const backupData = JSON.parse(text);

        setProgress(60);
        const { data, error } = await supabase.functions.invoke("db-management", {
          body: { action: "import-data", backup_data: backupData },
        });
        if (error) throw new Error(error.message);
        (data?.logs ?? []).forEach((log: string) => setLogs((l) => [...l, log]));
      } else {
        setLogs((l) => [...l, "Inicjalizacja danych..."]);
        setProgress(60);

        const seedPayload: Record<string, unknown> = {
          action: "seed",
          db_type: dbType,
          company_name: companyName || "Moja Aplikacja",
        };
        if (dbType === "postgres") {
          Object.assign(seedPayload, { host: pgHost, port: parseInt(pgPort), database: pgDatabase });
        }
        if (dbType === "supabase") {
          seedPayload.supabase_url = sbUrl;
        }

        const { data, error } = await supabase.functions.invoke("db-management", { body: seedPayload });
        if (error) throw new Error(error.message);
        (data?.logs ?? []).forEach((log: string) => setLogs((l) => [...l, log]));
      }

      // Step 3: Upgrade to super_admin
      if (signUpData.user) {
        setLogs((l) => [...l, "Przypisywanie roli super_admin..."]);
        // The handle_new_user trigger already created a 'user' role, update it
        const { error: roleError } = await supabase
          .from("user_roles")
          .update({ role: "super_admin" as any })
          .eq("user_id", signUpData.user.id);
        if (roleError) {
          setLogs((l) => [...l, `⚠️ Nie udało się ustawić roli: ${roleError.message}`]);
        } else {
          setLogs((l) => [...l, "✅ Rola super_admin przypisana."]);
        }
      }

      setProgress(100);
      setLogs((l) => [...l, "🎉 Instalacja zakończona pomyślnie!"]);
      sessionStorage.setItem("setup_initialized", "true");

      // Sign out so user can log in fresh
      await supabase.auth.signOut();

      setTimeout(() => navigate("/login"), 3000);
    } catch (err: any) {
      setLogs((l) => [...l, `❌ Błąd: ${err.message}`]);
      setExecuting(false);
    }
  }

  function handleBackupFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.name.endsWith(".json")) {
        toast.error("Plik musi być w formacie JSON");
        return;
      }
      setBackupFile(file);
    }
  }

  function getNextStep(current: number): number {
    if (current === 0 && dbType === "current") return 3; // skip DB choice + connection
    if (current === 1 && dbType === "current") return 3;
    return current + 1;
  }

  function getPrevStep(current: number): number {
    if (current === 3 && dbType === "current") return 0; // go back to install mode
    return current - 1;
  }

  function canProceed(): boolean {
    switch (step) {
      case 0: return installMode !== null && (dbType === "current" || installMode !== null);
      case 1: return dbType !== null;
      case 2:
        if (dbType === "current") return true;
        if (dbType === "postgres") return connectionTested;
        if (dbType === "supabase") return connectionTested;
        return false;
      case 3:
        if (installMode === "restore") return backupFile !== null;
        return companyName.length > 0;
      case 4: return adminEmail.length > 0 && adminPassword.length >= 6;
      default: return false;
    }
  }

  function renderStep() {
    switch (step) {
      // ── Step 0: Install mode ──
      case 0:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Tryb instalacji</h2>
            <p className="text-muted-foreground">Wybierz jak chcesz rozpocząć.</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${installMode === "new" && dbType === "current" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => { setInstallMode("new"); setDbType("current"); }}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Server className="h-6 w-6 text-primary" /></div>
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        Aktualna baza
                        <Badge variant="default" className="text-[10px] px-1.5 py-0">Zalecane</Badge>
                      </CardTitle>
                      <CardDescription>Użyj bieżącej bazy danych. Nie wymaga dodatkowej konfiguracji.</CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${installMode === "new" && dbType !== "current" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => { setInstallMode("new"); setDbType(null); }}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Building2 className="h-6 w-6 text-primary" /></div>
                    <div>
                      <CardTitle className="text-base">Nowa instalacja</CardTitle>
                      <CardDescription>Skonfiguruj aplikację z zewnętrzną bazą danych</CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${installMode === "restore" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => { setInstallMode("restore"); setDbType(null); }}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Upload className="h-6 w-6 text-primary" /></div>
                    <div>
                      <CardTitle className="text-base">Przywróć z backupu</CardTitle>
                      <CardDescription>Wgraj plik JSON z danymi</CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>
            </div>
          </div>
        );

      // ── Step 1: DB choice ──
      case 1:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Wybór bazy danych</h2>
            <p className="text-muted-foreground">Gdzie będą przechowywane dane aplikacji?</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${dbType === "current" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => { setDbType("current"); setConnectionTested(false); }}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Server className="h-6 w-6 text-primary" /></div>
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        Aktualna baza
                        <Badge variant="default" className="text-[10px] px-1.5 py-0">Zalecane</Badge>
                      </CardTitle>
                      <CardDescription>Użyj bieżącej bazy danych. Nie wymaga dodatkowej konfiguracji.</CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${dbType === "postgres" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => { setDbType("postgres"); setConnectionTested(false); }}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Database className="h-6 w-6 text-primary" /></div>
                    <div>
                      <CardTitle className="text-base">PostgreSQL</CardTitle>
                      <CardDescription>Połącz z własnym serwerem PostgreSQL. Pełna kontrola nad danymi.</CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${dbType === "supabase" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => { setDbType("supabase"); setConnectionTested(false); }}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Cloud className="h-6 w-6 text-primary" /></div>
                    <div>
                      <CardTitle className="text-base">Supabase</CardTitle>
                      <CardDescription>Połącz z zewnętrznym projektem Supabase. Wymaga URL i klucza service role.</CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>
            </div>
          </div>
        );

      // ── Step 2: Connection form ──
      case 2:
        if (dbType === "current") {
          return (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold text-foreground">Połączenie z bazą danych</h2>
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Server className="h-6 w-6 text-primary" /></div>
                    <div>
                      <CardTitle className="text-base">Aktualna baza danych</CardTitle>
                      <CardDescription>Połączenie jest już skonfigurowane. Możesz przejść dalej.</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <Badge variant="default" className="gap-1">
                    <CheckCircle2 className="h-3 w-3" /> Połączono
                  </Badge>
                </CardContent>
              </Card>
            </div>
          );
        }
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Konfiguracja połączenia</h2>
            {dbType === "postgres" ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="pg-host">Host</Label>
                    <Input id="pg-host" value={pgHost} onChange={(e) => setPgHost(e.target.value)} placeholder="localhost" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pg-port">Port</Label>
                    <Input id="pg-port" value={pgPort} onChange={(e) => setPgPort(e.target.value)} placeholder="5432" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pg-database">Nazwa bazy danych</Label>
                  <Input id="pg-database" value={pgDatabase} onChange={(e) => setPgDatabase(e.target.value)} placeholder="my_database" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="pg-user">Użytkownik</Label>
                    <Input id="pg-user" value={pgUsername} onChange={(e) => setPgUsername(e.target.value)} placeholder="postgres" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pg-pass">Hasło</Label>
                    <Input id="pg-pass" type="password" value={pgPassword} onChange={(e) => setPgPassword(e.target.value)} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sb-url">Supabase URL</Label>
                  <Input id="sb-url" value={sbUrl} onChange={(e) => setSbUrl(e.target.value)} placeholder="https://xyz.supabase.co" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sb-key">Service Role Key</Label>
                  <Input id="sb-key" type="password" value={sbServiceKey} onChange={(e) => setSbServiceKey(e.target.value)} placeholder="eyJ..." />
                </div>
              </div>
            )}
            <div className="flex items-center gap-3">
              <Button onClick={testConnection} disabled={testingConnection} variant="outline">
                {testingConnection && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Testuj połączenie
              </Button>
              {connectionTested && (
                <Badge variant="default" className="gap-1">
                  <CheckCircle2 className="h-3 w-3" /> Połączono
                </Badge>
              )}
            </div>
          </div>
        );

      // ── Step 3: Company / Restore ──
      case 3:
        if (installMode === "restore") {
          return (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold text-foreground">Przywracanie z backupu</h2>
              <p className="text-muted-foreground">Wgraj plik JSON z poprzedniego eksportu danych.</p>
              <div className="space-y-1.5">
                <Label htmlFor="backup-file">Plik backupu (.json)</Label>
                <Input id="backup-file" type="file" accept=".json" onChange={handleBackupFileChange} />
              </div>
              {backupFile && (
                <Badge variant="secondary">{backupFile.name} ({(backupFile.size / 1024).toFixed(1)} KB)</Badge>
              )}
            </div>
          );
        }
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Dane firmy</h2>
            <p className="text-muted-foreground">Podstawowe informacje o Twojej organizacji. Możesz je zmienić później w ustawieniach.</p>
            <div className="space-y-1.5">
              <Label htmlFor="company-name">Nazwa firmy / aplikacji</Label>
              <Input id="company-name" value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Moja Firma" />
            </div>
          </div>
        );

      // ── Step 4: Admin account ──
      case 4:
        if (executing) {
          return (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold text-foreground">Wykonywanie instalacji</h2>
              <Progress value={progress} className="h-2" />
              <div className="bg-muted rounded-lg p-4 max-h-64 overflow-y-auto space-y-1 font-mono text-xs">
                {logs.map((log, i) => (
                  <div key={i} className="text-muted-foreground">{log}</div>
                ))}
              </div>
              {progress === 100 && (
                <p className="text-sm text-primary font-medium">Przekierowanie do logowania za 3 sekundy...</p>
              )}
            </div>
          );
        }
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Konto Super Administratora</h2>
            <p className="text-muted-foreground">Utwórz główne konto administracyjne.</p>
            <div className="flex items-center gap-2 mb-2">
              <Shield className="h-4 w-4 text-primary" />
              <span className="text-sm text-muted-foreground">To konto będzie miało pełne uprawnienia w systemie.</span>
            </div>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="admin-email">Email</Label>
                <Input id="admin-email" type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="admin@example.com" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admin-pass">Hasło</Label>
                <Input id="admin-pass" type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="min. 6 znaków" />
              </div>
            </div>
          </div>
        );
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-foreground">Kreator konfiguracji</h1>
          <p className="text-muted-foreground text-sm mt-1">Krok {step + 1} z {totalSteps}</p>
          <Progress value={((step + 1) / totalSteps) * 100} className="h-1 mt-3" />
        </div>

        <Card>
          <CardContent className="pt-6">
            {renderStep()}

            {!executing && (
              <div className="flex justify-between mt-6 pt-4 border-t">
                <Button variant="ghost" onClick={() => setStep((s) => getPrevStep(s))} disabled={step === 0}>
                  <ArrowLeft className="mr-2 h-4 w-4" /> Wstecz
                </Button>
                {step < 4 ? (
                  <Button onClick={() => setStep((s) => getNextStep(s))} disabled={!canProceed()}>
                    Dalej <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                ) : (
                  <Button onClick={executeSetup} disabled={!canProceed()}>
                    Zainstaluj <CheckCircle2 className="ml-2 h-4 w-4" />
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
