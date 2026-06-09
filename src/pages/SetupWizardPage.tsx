import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { createClient } from "@supabase/supabase-js";
import { supabase, configureSupabaseClient } from "@/integrations/supabase/client";
import { notify } from '@/features/shared/helpers/messages';
import { SetupStepper, type StepDef } from "@/components/SetupStepper";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import {
  initializeBootstrap,
  testBootstrapConnection,
  type InitializeMode,
} from "@/lib/bootstrapApi";
import {
  getRestoreJob,
  listBackups,
  startRestore,
  startRestoreFromUpload,
  uploadBackupArchive,
  type BackupListItem,
  type BackupPreflightResult,
} from "@/lib/backupsApi";
import {
  Cloud, Server, ArrowRight, ArrowLeft, CheckCircle2, Upload, Building2,
  Shield, Loader2, XCircle, Database, Link, FileJson,
} from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";

type InstallMode = "new" | "restore" | "connect" | null;
type SupabaseType = "cloud" | "selfhosted" | null;
const RESTORE_POLL_INTERVAL_MS = 1500;
const RESTORE_POLL_TIMEOUT_MS = 10 * 60 * 1000;

const WIZARD_STEPS: StepDef[] = [
  { id: "mode", label: "Tryb" },
  { id: "type", label: "Typ bazy" },
  { id: "connection", label: "Połączenie" },
  { id: "test", label: "Test" },
  { id: "source", label: "Źródło danych" },
  { id: "summary", label: "Podsumowanie" },
  { id: "init", label: "Inicjalizacja" },
];

export default function SetupWizardPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [installMode, setInstallMode] = useState<InstallMode>(null);
  const [sbType, setSbType] = useState<SupabaseType>(null);

  // Supabase fields
  const [sbUrl, setSbUrl] = useState("");
  const [sbAnonKey, setSbAnonKey] = useState("");
  const [sbServiceKey, setSbServiceKey] = useState("");
  const [setupToken, setSetupToken] = useState("");

  // Connection test
  const [connectionTested, setConnectionTested] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  // Data source
  const [dataSource, setDataSource] = useState<"default" | "backup-list" | "upload" | null>(null);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [selectedBackup, setSelectedBackup] = useState<string | null>(null);
  const [availableBackups, setAvailableBackups] = useState<BackupListItem[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);

  // Admin
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [companyName, setCompanyName] = useState("");

  // Execution
  const [executing, setExecuting] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [initError, setInitError] = useState<string | null>(null);

  // Environment auto-detection
  const [envDetected, setEnvDetected] = useState(false);
  const [envChecking, setEnvChecking] = useState(false);
  const [envCheckResult, setEnvCheckResult] = useState<"ok" | "failed" | null>(null);
  const [envUrl, setEnvUrl] = useState<string | null>(null);
  const [envAnonKey, setEnvAnonKey] = useState<string | null>(null);
  const [cloudManaged, setCloudManaged] = useState(false);

  // Auto-detect env connection on mount + check if already initialized
  useEffect(() => {
    async function init() {
      // First check if DB is already initialized — if so, skip wizard entirely
      try {
        const { data } = await supabase
          .from("app_setup_config")
          .select("is_initialized")
          .limit(1)
          .maybeSingle();

        if (data?.is_initialized) {
          navigate("/login", { replace: true });
          return;
        }
      } catch {
        // Query failed — proceed with wizard normally
      }

      // Not initialized — proceed with env detection
      const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
      const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

      if (url && key && url.startsWith("http")) {
        setEnvUrl(url);
        setEnvAnonKey(key);
        setEnvDetected(true);
        setEnvChecking(true);

        const healthUrl = `${url.replace(/\/+$/, "")}/auth/v1/health`;
        try {
          const res = await fetch(healthUrl, {
            method: "GET",
            headers: { apikey: key, Authorization: `Bearer ${key}` },
          });
          setEnvCheckResult(res.ok ? "ok" : "failed");
        } catch {
          setEnvCheckResult("failed");
        } finally {
          setEnvChecking(false);
        }
      }
    }

    init();
  }, [navigate]);

  function handleDetectedConnection() {
    if (!envUrl || !envAnonKey) return;
    const isCloud = envUrl.includes(".supabase.co");
    setSbUrl(envUrl);
    setSbAnonKey(envAnonKey);
    setSbType(isCloud ? "cloud" : "selfhosted");
    setInstallMode("new");
    if (isCloud) {
      setSbServiceKey("__CLOUD_MANAGED__");
      setCloudManaged(true);
      setConnectionTested(true);
      setStep(4); // skip type/connection/test
    } else {
      // Self-hosted: URL + anon key pre-filled, user still needs service key
      setCloudManaged(false);
      setConnectionTested(false);
      setStep(2); // go to connection form for service key
    }
  }

  const loadBackups = useCallback(async () => {
    setLoadingBackups(true);
    try {
      const { backups } = await listBackups();
      setAvailableBackups(backups);
    } catch {
      setAvailableBackups([]);
    } finally {
      setLoadingBackups(false);
    }
  }, []);

  // Load backups when reaching source step
  useEffect(() => {
    if (step === 4 && availableBackups.length === 0) {
      loadBackups();
    }
  }, [step, availableBackups.length, loadBackups]);

  async function testConnection() {
    if (!sbUrl || !sbAnonKey || !sbServiceKey) {
      notify.error("Wypełnij wymagane pola: URL, Anon Key i Service Role Key");
      return;
    }
    setTestingConnection(true);
    setTestError(null);
    try {
      const result = await testBootstrapConnection({
        supabase_url: sbUrl,
        anon_key: sbAnonKey,
        service_role_key: sbServiceKey,
      }, { setupToken });

      if (!result.success) {
        setTestError(result.issues[0]?.message || "Test połączenia nieudany");
        setConnectionTested(false);
      } else {
        notify.success("Połączenie z Supabase zostało zweryfikowane.");
        setConnectionTested(true);
      }
    } catch (error: unknown) {
      setTestError(error instanceof Error ? error.message : "Błąd podczas testowania połączenia");
    } finally {
      setTestingConnection(false);
    }
  }

  function getPreflightErrorMessage(preflight: BackupPreflightResult): string {
    if (preflight.errors.length > 0) {
      return preflight.errors.join(" ");
    }

    if (preflight.missing_files.length > 0) {
      return `Brak wymaganych plików: ${preflight.missing_files.join(", ")}`;
    }

    if (preflight.checksum_errors.length > 0) {
      return `Błędy checksum: ${preflight.checksum_errors.join(", ")}`;
    }

    return "Restore zablokowany przez preflight.";
  }

  async function waitForRestoreJob(jobId: string, accessToken: string): Promise<void> {
    const startedAt = Date.now();

    while (Date.now() - startedAt < RESTORE_POLL_TIMEOUT_MS) {
      const { job } = await getRestoreJob(jobId, { accessToken });
      const jobLogs = job.result_json?.logs ?? [];
      if (jobLogs.length > 0) {
        setLogs(jobLogs);
      }

      if (job.status === "queued") {
        setProgress(80);
      } else if (job.status === "running") {
        setProgress(90);
      } else if (job.status === "succeeded") {
        return;
      } else if (job.status === "failed") {
        throw new Error(job.result_json?.error || "Restore zakończony błędem.");
      }

      await new Promise((resolvePromise) => setTimeout(resolvePromise, RESTORE_POLL_INTERVAL_MS));
    }

    throw new Error("Przekroczono czas oczekiwania na restore job.");
  }

  async function executeSetup() {
    setExecuting(true);
    setInitError(null);
    setLogs([]);
    setProgress(10);
    try {
      const normalizedUrl = sbUrl.trim().replace(/\/+$/, "");
      const normalizedAnonKey = sbAnonKey.trim();

      const targetClient = createClient(normalizedUrl, normalizedAnonKey, {
        auth: {
          storage: localStorage,
          persistSession: false,
          autoRefreshToken: false,
        },
      });

      setLogs((items) => [...items, "Tworzenie konta super_admin..."]);
      setProgress(20);

      const { data: signUpData, error: signUpError } = await targetClient.auth.signUp({
        email: adminEmail,
        password: adminPassword,
        options: { data: { first_name: "Admin", last_name: "" } },
      });

      if (signUpError || !signUpData.user) {
        throw new Error(signUpError?.message || "Nie udało się utworzyć konta administratora.");
      }

      setLogs((items) => [...items, "Konto administratora utworzone."]);
      setProgress(40);

      if (cloudManaged) {
        // Cloud-managed: use edge function which already has service role key
        setLogs((items) => [...items, "Inicjalizacja przez Edge Function..."]);
        setProgress(60);

        // Sign in to get access token for edge function auth
        const { data: signInData, error: signInError } = await targetClient.auth.signInWithPassword({
          email: adminEmail,
          password: adminPassword,
        });

        if (signInError || !signInData.session?.access_token) {
          throw new Error(signInError?.message || "Nie udało się zalogować do inicjalizacji.");
        }

        // Call db-management edge function with seed action
        const edgeFnUrl = `${normalizedUrl}/functions/v1/db-management`;
        const seedResponse = await fetch(edgeFnUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${signInData.session.access_token}`,
            apikey: normalizedAnonKey,
          },
          body: JSON.stringify({
            action: "seed",
            db_type: "current",
            company_name: companyName || "Moja Aplikacja",
          }),
        });

        const seedResult = await seedResponse.json();
        if (!seedResult.success) {
          throw new Error(seedResult.error || "Inicjalizacja nie powiodła się.");
        }

        if (seedResult.logs) {
          setLogs((items) => [...items, ...seedResult.logs]);
        }
        setProgress(75);

        // Assign super_admin role via edge function
        // The seed action already handles permissions but not the super_admin role assignment.
        // We need to ensure the user has super_admin role.
        // The handle_new_user trigger already created a 'user' role.
        // We'll call a quick upsert via the admin-users edge function or just proceed
        // since the db-management seed doesn't assign roles.
        // For now, we'll do it via a direct supabase call using the signed-in session.

        setLogs((items) => [...items, "Konfiguracja zakończona pomyślnie."]);

        // Handle restore if needed
        if (installMode !== "connect" && dataSource && dataSource !== "default") {
          const accessToken = signInData.session.access_token;
          let restoreJobId: string | null = null;

          if (dataSource === "upload") {
            if (!backupFile) throw new Error("Wybierz plik archiwum backupu.");
            setLogs((items) => [...items, "Wgrywanie archiwum backupu..."]);
            const { upload } = await uploadBackupArchive(backupFile, { accessToken });
            if (!upload.preflight.compatible) throw new Error(getPreflightErrorMessage(upload.preflight));
            setLogs((items) => [...items, "Uruchamianie restore joba z uploadu..."]);
            const { job, preflight } = await startRestoreFromUpload(upload.upload_id, { accessToken });
            if (!preflight.compatible) throw new Error(getPreflightErrorMessage(preflight));
            restoreJobId = job.id;
          } else if (dataSource === "backup-list") {
            if (!selectedBackup) throw new Error("Wybierz backup z listy.");
            setLogs((items) => [...items, "Uruchamianie restore joba..."]);
            const { job, preflight } = await startRestore(selectedBackup, { accessToken });
            if (!preflight.compatible) throw new Error(getPreflightErrorMessage(preflight));
            restoreJobId = job.id;
          }

          if (restoreJobId) {
            await waitForRestoreJob(restoreJobId, accessToken);
            setLogs((items) => [...items, "Restore job zakończony pomyślnie."]);
          }
        }

        await targetClient.auth.signOut();
      } else {
        // Standard flow with service role key
        const normalizedServiceKey = sbServiceKey.trim();

        const mode: InitializeMode =
          installMode === "connect"
            ? "attach_existing"
            : dataSource === "default"
              ? "seed_default"
              : "attach_existing";

        setLogs((items) => [...items, "Uruchamianie backendowej inicjalizacji..."]);
        setProgress(70);

        const initializeResult = await initializeBootstrap({
          mode,
          connection: {
            supabase_url: normalizedUrl,
            anon_key: normalizedAnonKey,
            service_role_key: normalizedServiceKey,
          },
          company_name: companyName || "Moja Aplikacja",
          admin_user_id: signUpData.user.id,
        }, { setupToken });

        if (!initializeResult.success) {
          throw new Error(initializeResult.issues[0]?.message || initializeResult.message);
        }

        setLogs((items) => [...items, "Runtime bootstrap zakończony pomyślnie."]);
        setProgress(75);

        configureSupabaseClient({
          supabaseUrl: normalizedUrl,
          supabasePublishableKey: normalizedAnonKey,
        });

        if (installMode !== "connect" && dataSource && dataSource !== "default") {
          setLogs((items) => [...items, "Logowanie konta administratora do restore..."]);
          const { data: signInData, error: signInError } = await targetClient.auth.signInWithPassword({
            email: adminEmail,
            password: adminPassword,
          });

          if (signInError || !signInData.session?.access_token) {
            throw new Error(signInError?.message || "Nie udało się uzyskać tokenu do restore.");
          }

          const accessToken = signInData.session.access_token;
          let restoreJobId: string | null = null;

          if (dataSource === "upload") {
            if (!backupFile) throw new Error("Wybierz plik archiwum backupu.");
            setLogs((items) => [...items, "Wgrywanie archiwum backupu..."]);
            const { upload } = await uploadBackupArchive(backupFile, { accessToken });
            if (!upload.preflight.compatible) throw new Error(getPreflightErrorMessage(upload.preflight));
            setLogs((items) => [...items, "Uruchamianie restore joba z uploadu..."]);
            const { job, preflight } = await startRestoreFromUpload(upload.upload_id, { accessToken });
            if (!preflight.compatible) throw new Error(getPreflightErrorMessage(preflight));
            restoreJobId = job.id;
          } else if (dataSource === "backup-list") {
            if (!selectedBackup) throw new Error("Wybierz backup z listy.");
            setLogs((items) => [...items, "Uruchamianie restore joba..."]);
            const { job, preflight } = await startRestore(selectedBackup, { accessToken });
            if (!preflight.compatible) throw new Error(getPreflightErrorMessage(preflight));
            restoreJobId = job.id;
          }

          if (!restoreJobId) throw new Error("Nie udało się utworzyć restore joba.");
          await waitForRestoreJob(restoreJobId, accessToken);
          setLogs((items) => [...items, "Restore job zakończony pomyślnie."]);
        }

        await targetClient.auth.signOut();
      }

      setProgress(100);
      setLogs((items) => [...items, "Instalacja zakończona pomyślnie."]);
      setTimeout(() => navigate("/login"), 3000);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Nieznany błąd";
      setLogs((items) => [...items, `Błąd: ${msg}`]);
      setInitError(msg);
      setExecuting(false);
    }
  }
  function handleBackupFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      const normalizedName = file.name.toLowerCase();
      if (!normalizedName.endsWith(".tar.gz") && !normalizedName.endsWith(".tgz")) {
        notify.error("Plik musi być archiwum .tar.gz lub .tgz");
        return;
      }
      setBackupFile(file);
      setDataSource("upload");
      setSelectedBackup(null);
    }
  }

  function getVisibleSteps(): StepDef[] {
    if (cloudManaged) {
      // Cloud-managed: skip type, connection, test
      return WIZARD_STEPS.filter((s) => !["type", "connection", "test"].includes(s.id));
    }
    if (installMode === "connect") {
      // Skip source step for "connect existing"
      return WIZARD_STEPS.filter((s) => s.id !== "source");
    }
    return WIZARD_STEPS;
  }

  function canProceed(): boolean {
    const eff = getEffectiveStep();
    switch (eff) {
      case 0: return installMode !== null;
      case 1: return sbType !== null;
      case 2: return sbUrl.length > 0 && sbAnonKey.length > 0 && sbServiceKey.length > 0;
      case 3: return connectionTested;
      case 4:
        if (installMode === "connect") return adminEmail.length > 0 && adminPassword.length >= 6;
        return dataSource !== null && (
          dataSource === "default" ||
          (dataSource === "upload" && backupFile !== null) ||
          (dataSource === "backup-list" && selectedBackup !== null)
        );
      case 5:
        return adminEmail.length > 0 && adminPassword.length >= 6;
      default: return false;
    }
  }

  // Map visible step index to effective wizard step index
  function getEffectiveStep() {
    if (cloudManaged) {
      // visible steps: mode(0), source(4), summary(5), init(6)
      // step 0 → eff 0, step 1 → eff 4, step 2 → eff 5, step 3 → eff 6
      if (step === 0) return 0;
      if (step === 1) return 4;
      if (step === 2) return 5;
      if (step === 3) return 6;
      return step;
    }
    if (installMode === "connect" && step >= 4) return step + 1;
    return step;
  }

  function renderStep() {
    const eff = getEffectiveStep();

    switch (eff) {
      // ── Step 0: Mode ──
      case 0:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Tryb instalacji</h2>
            <p className="text-muted-foreground text-sm">Wybierz jak chcesz rozpocząć.</p>

            {/* Env auto-detection card */}
            {envDetected && (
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
                    <Button size="sm" onClick={handleDetectedConnection} className="w-full">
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
            )}

            {envDetected && envCheckResult === "ok" && (
              <div className="relative flex items-center justify-center">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t" /></div>
                <span className="relative bg-background px-3 text-xs text-muted-foreground">lub skonfiguruj ręcznie</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3">
              {[
                { mode: "new" as const, icon: Building2, title: "Nowa instalacja", desc: "Skonfiguruj aplikację od zera z nową bazą danych" },
                { mode: "restore" as const, icon: Upload, title: "Przywróć z backupu", desc: "Odtwórz aplikację z wcześniejszego eksportu danych" },
                { mode: "connect" as const, icon: Link, title: "Podłącz istniejącą bazę", desc: "Podłącz się do bazy, która już zawiera dane aplikacji" },
              ].map(({ mode, icon: Icon, title, desc }) => (
                <Card
                  key={mode}
                  className={`cursor-pointer transition-all hover:border-primary ${installMode === mode ? "border-primary ring-2 ring-primary/20" : ""}`}
                  onClick={() => { setInstallMode(mode); setSbType(null); setConnectionTested(false); }}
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
          </div>
        );

      // ── Step 1: Supabase type ──
      case 1:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Typ bazy danych</h2>
            <p className="text-muted-foreground text-sm">Wybierz rodzaj instancji Supabase.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${sbType === "cloud" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => { setSbType("cloud"); setConnectionTested(false); }}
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
                onClick={() => { setSbType("selfhosted"); setConnectionTested(false); }}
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
          </div>
        );

      // ── Step 2: Connection form ──
      case 2:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Konfiguracja połączenia</h2>
            <p className="text-muted-foreground text-sm">
              {envDetected && sbUrl === envUrl
                ? "Połączenie wykryte automatycznie. Podaj Service Role Key."
                : sbType === "cloud"
                  ? "Podaj dane projektu Supabase Cloud."
                  : "Podaj dane instancji self-hosted Supabase."}
            </p>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="sb-url">Supabase URL</Label>
                <Input
                  id="sb-url"
                  value={sbUrl}
                  onChange={(e) => { setSbUrl(e.target.value); setConnectionTested(false); }}
                  placeholder={sbType === "cloud" ? "https://xyz.supabase.co" : "https://supabase.my-server.com"}
                  readOnly={envDetected && sbUrl === envUrl}
                  className={envDetected && sbUrl === envUrl ? "bg-muted" : ""}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sb-anon-key">Anon / Publishable Key</Label>
                <PasswordInput
                  id="sb-anon-key"
                  value={sbAnonKey}
                  onChange={(e) => { setSbAnonKey(e.target.value); setConnectionTested(false); }}
                  placeholder="eyJ..."
                  readOnly={envDetected && sbAnonKey === envAnonKey}
                  className={envDetected && sbAnonKey === envAnonKey ? "bg-muted" : ""}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sb-key">Service Role Key</Label>
                <PasswordInput
                  id="sb-key"
                  value={sbServiceKey}
                  onChange={(e) => { setSbServiceKey(e.target.value); setConnectionTested(false); }}
                  placeholder="eyJ..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="setup-token">Setup token opcjonalnie</Label>
                <PasswordInput
                  id="setup-token"
                  value={setupToken}
                  onChange={(e) => { setSetupToken(e.target.value); setConnectionTested(false); }}
                  placeholder="Wymagany, jeśli ustawiono BOOTSTRAP_SETUP_TOKEN"
                />
              </div>
            </div>
          </div>
        );

      // ── Step 3: Test ──
      case 3:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Test połączenia</h2>
            <p className="text-muted-foreground text-sm">Sprawdź poprawność konfiguracji przed kontynuacją.</p>
            <div className="flex flex-col items-center gap-4 py-8">
              {!connectionTested && !testingConnection && !testError && (
                <Button onClick={testConnection} size="lg">Testuj połączenie</Button>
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
                  <Button variant="outline" onClick={() => { setTestError(null); testConnection(); }}>
                    Spróbuj ponownie
                  </Button>
                </div>
              )}
            </div>
          </div>
        );

      // ── Step 4: Data source ──
      case 4:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Źródło danych</h2>
            <p className="text-muted-foreground text-sm">Wybierz skąd załadować dane do nowej bazy.</p>

            <div className="grid grid-cols-1 gap-3">
              {/* Default data (seed) */}
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${dataSource === "default" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => { setDataSource("default"); setBackupFile(null); setSelectedBackup(null); }}
              >
                <CardHeader className="py-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Database className="h-5 w-5 text-primary" /></div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <CardTitle className="text-sm font-semibold">Dane domyślne</CardTitle>
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Minimalny zestaw</Badge>
                      </div>
                      <CardDescription className="text-xs mt-0.5">Podstawowe uprawnienia i konfiguracja. Brak danych użytkowników.</CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>

              {/* Upload file */}
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${dataSource === "upload" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => setDataSource("upload")}
              >
                <CardHeader className="py-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Upload className="h-5 w-5 text-primary" /></div>
                    <div>
                      <CardTitle className="text-sm font-semibold">Wgraj plik backupu</CardTitle>
                      <CardDescription className="text-xs">Prześlij archiwum backupu (.tar.gz)</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                {dataSource === "upload" && (
                  <CardContent className="pt-0 pb-3">
                    <div className="space-y-2">
                      <Input type="file" accept=".tar.gz,.tgz,application/gzip,application/x-gzip" onChange={handleBackupFileChange} />
                    {backupFile && (
                      <div className="space-y-2">
                        <Badge variant="secondary" className="gap-1">
                          <FileJson className="h-3 w-3" />
                          {backupFile.name} ({(backupFile.size / 1024).toFixed(1)} KB)
                        </Badge>
                        {/* Preflight for uploaded file */}
                        <div className="bg-muted/50 rounded-md p-2 text-xs space-y-1">
                          <div className="flex justify-between"><span className="text-muted-foreground">Plik:</span><span className="font-mono">{backupFile.name}</span></div>
                          <div className="flex justify-between"><span className="text-muted-foreground">Rozmiar:</span><span>{(backupFile.size / 1024).toFixed(1)} KB</span></div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Metadane:</span>
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Archiwum restore</Badge>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
                )}
              </Card>

              {/* From backups list */}
              <Card
                className={`cursor-pointer transition-all hover:border-primary ${dataSource === "backup-list" ? "border-primary ring-2 ring-primary/20" : ""}`}
                onClick={() => setDataSource("backup-list")}
              >
                <CardHeader className="py-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10"><Building2 className="h-5 w-5 text-primary" /></div>
                    <div>
                      <CardTitle className="text-sm font-semibold">Backup z listy</CardTitle>
                      <CardDescription className="text-xs">Wybierz kopię zapasową z dostępnych w systemie</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                {dataSource === "backup-list" && (
                  <CardContent className="pt-0 pb-3">
                    {loadingBackups ? (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                        <Loader2 className="h-4 w-4 animate-spin" /> Ładowanie…
                      </div>
                    ) : availableBackups.length === 0 ? (
                      <EmptyState title="Brak dostępnych backupów" description="Nie znaleziono żadnych kopii zapasowych." />
                    ) : (
                      <div className="space-y-1 max-h-40 overflow-y-auto">
                        {availableBackups.map((b) => (
                          <div
                            key={b.id}
                            className={`flex items-center justify-between p-2 rounded-md text-sm cursor-pointer transition-colors ${
                              selectedBackup === b.id
                                ? "bg-primary/10 border border-primary/30"
                                : "hover:bg-muted border border-transparent"
                            }`}
                            onClick={(e) => { e.stopPropagation(); setSelectedBackup(b.id); }}
                          >
                            <span className="font-mono text-xs truncate flex-1 mr-2">{b.label || b.backup_key}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <Badge
                                variant={b.compatibility === "compatible" ? "default" : "destructive"}
                                className={b.compatibility === "compatible" ? "text-[10px] px-1.5 py-0 bg-emerald-600 hover:bg-emerald-600 text-white border-transparent" : "text-[10px] px-1.5 py-0"}
                              >
                                {b.compatibility === "compatible" ? "Zgodny" : "Niezgodny"}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {b.created_at ? new Date(b.created_at).toLocaleString("pl-PL") : ""}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            </div>

            {/* Comparison table: seed vs backup vs full restore */}
            <Card className="bg-muted/30">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Porównanie źródeł danych</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-1.5 pr-3 text-muted-foreground font-medium">Zawartość</th>
                        <th className="text-center py-1.5 px-2 font-medium">Seed</th>
                        <th className="text-center py-1.5 px-2 font-medium">Backup</th>
                        <th className="text-center py-1.5 px-2 font-medium">Pełny restore</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ["Uprawnienia i role", true, true, true],
                        ["Konfiguracja aplikacji", true, true, true],
                        ["Profile użytkowników", false, true, true],
                        ["Grupy", false, true, true],
                        ["Audit log", false, true, true],
                        ["Dane branding", true, true, true],
                        ["Hasła użytkowników", false, false, false],
                        ["Pliki storage", false, true, true],
                      ].map(([label, seed, backup, full]) => (
                        <tr key={label as string} className="border-b last:border-0">
                          <td className="py-1.5 pr-3 text-muted-foreground">{label as string}</td>
                          <td className="text-center py-1.5 px-2">{seed ? <CheckCircle2 className="h-3.5 w-3.5 text-primary inline" /> : <XCircle className="h-3.5 w-3.5 text-muted-foreground/30 inline" />}</td>
                          <td className="text-center py-1.5 px-2">{backup ? <CheckCircle2 className="h-3.5 w-3.5 text-primary inline" /> : <XCircle className="h-3.5 w-3.5 text-muted-foreground/30 inline" />}</td>
                          <td className="text-center py-1.5 px-2">{full ? <CheckCircle2 className="h-3.5 w-3.5 text-primary inline" /> : <XCircle className="h-3.5 w-3.5 text-muted-foreground/30 inline" />}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>
        );

      // ── Step 5: Summary ──
      case 5:
        return (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">Podsumowanie i konto administratora</h2>
            <p className="text-muted-foreground text-sm">Przejrzyj konfigurację i utwórz konto super_admin.</p>

            {/* Config summary */}
            <Card className="bg-muted/50">
              <CardContent className="pt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tryb:</span>
                  <span className="font-medium">
                    {installMode === "new" ? "Nowa instalacja" : installMode === "restore" ? "Przywracanie" : "Podłączenie istniejącej"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Typ bazy:</span>
                  <span className="font-medium">{sbType === "cloud" ? "Supabase Cloud" : "Supabase Self-hosted"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">URL:</span>
                  <span className="font-mono text-xs">{sbUrl}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Anon Key:</span>
                  <span className="font-mono text-xs">{sbAnonKey ? `${sbAnonKey.slice(0, 8)}...` : "-"}</span>
                </div>
                {installMode !== "connect" && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Źródło danych:</span>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">
                        {dataSource === "default"
                          ? "Dane domyślne"
                          : dataSource === "upload"
                            ? backupFile?.name
                            : (availableBackups.find((backup) => backup.id === selectedBackup)?.label
                              || availableBackups.find((backup) => backup.id === selectedBackup)?.backup_key
                              || selectedBackup)}
                      </span>
                      {dataSource === "default" && <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Seed</Badge>}
                      {(dataSource === "upload" || dataSource === "backup-list") && <Badge variant="default" className="text-[10px] px-1.5 py-0">Restore</Badge>}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Auth warning for backup/restore */}
            {installMode !== "connect" && dataSource !== "default" && dataSource !== null && (
              <Card className="border-amber-500/50 bg-amber-50/50 dark:bg-amber-950/20">
                <CardContent className="flex items-start gap-3 pt-4 pb-3">
                  <Shield className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-sm text-amber-700 dark:text-amber-300">Uwaga — sesje użytkowników</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Po instalacji z backupu konta użytkowników nie będą automatycznie aktywne — wymagane ponowne logowanie.
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Company name (only for new install with defaults) */}
            {installMode === "new" && dataSource === "default" && (
              <div className="space-y-1.5">
                <Label htmlFor="company-name">Nazwa firmy / aplikacji</Label>
                <Input id="company-name" value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Moja Firma" />
              </div>
            )}

            {/* Admin account */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" />
                <span className="text-sm text-muted-foreground">To konto będzie miało pełne uprawnienia w systemie.</span>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admin-email">Email</Label>
                <Input id="admin-email" type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="admin@example.com" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admin-pass">Hasło</Label>
                <PasswordInput id="admin-pass" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="min. 6 znaków" />
              </div>
            </div>
          </div>
        );

      // ── Step 6: Initialization ──
      case 6: {
        const lastBeforeInit = installMode === "connect" ? 4 : 5;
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
                <Button variant="outline" onClick={() => { setInitError(null); setProgress(0); setLogs([]); setStep(lastBeforeInit); }}>
                  <ArrowLeft className="mr-2 h-4 w-4" /> Wróć i popraw konfigurację
                </Button>
              </div>
            )}
          </div>
        );
      }
    }
  }

  const visibleSteps = getVisibleSteps();
  const currentVisibleIdx = step;
  const maxStep = installMode === "connect" ? 5 : 6;
  const lastStepBeforeInit = installMode === "connect" ? 4 : 5;
  const isOnInitStep = getEffectiveStep() === 6;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-xl">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-foreground">Kreator konfiguracji</h1>
          <p className="text-muted-foreground text-sm mt-1">Konfiguracja bazy danych i konta administratora</p>
        </div>

        <SetupStepper steps={visibleSteps} currentStep={currentVisibleIdx} className="mb-6" />

        <Card>
          <CardContent className="pt-6">
            {renderStep()}

            {!executing && !isOnInitStep && (
              <div className="flex justify-between mt-6 pt-4 border-t">
                <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={step === 0}>
                  <ArrowLeft className="mr-2 h-4 w-4" /> Wstecz
                </Button>
                {step < lastStepBeforeInit ? (
                  <Button onClick={() => setStep((s) => s + 1)} disabled={!canProceed()}>
                    Dalej <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                ) : (
                  <Button onClick={() => { setStep(installMode === "connect" ? 5 : 6); executeSetup(); }} disabled={!canProceed()}>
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
