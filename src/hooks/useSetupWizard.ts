import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { createClient } from "@supabase/supabase-js";
import { supabase, configureSupabaseClient } from "@/integrations/supabase/client";
import { notify } from '@/features/shared/helpers/messages';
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
import type { StepDef } from "@/components/SetupStepper";

export type InstallMode = "new" | "restore" | "connect" | null;
export type SupabaseType = "cloud" | "selfhosted" | null;

export const RESTORE_POLL_INTERVAL_MS = 1500;
export const RESTORE_POLL_TIMEOUT_MS = 10 * 60 * 1000;

export const WIZARD_STEPS: StepDef[] = [
  { id: "mode", label: "Tryb" },
  { id: "type", label: "Typ bazy" },
  { id: "connection", label: "Połączenie" },
  { id: "test", label: "Test" },
  { id: "source", label: "Źródło danych" },
  { id: "summary", label: "Podsumowanie" },
  { id: "init", label: "Inicjalizacja" },
];

export function useSetupWizard() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [installMode, setInstallMode] = useState<InstallMode>(null);
  const [sbType, setSbType] = useState<SupabaseType>(null);

  const [sbUrl, setSbUrl] = useState("");
  const [sbAnonKey, setSbAnonKey] = useState("");
  const [sbServiceKey, setSbServiceKey] = useState("");
  const [setupToken, setSetupToken] = useState("");

  const [connectionTested, setConnectionTested] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  const [dataSource, setDataSource] = useState<"default" | "backup-list" | "upload" | null>(null);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [selectedBackup, setSelectedBackup] = useState<string | null>(null);
  const [availableBackups, setAvailableBackups] = useState<BackupListItem[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);

  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [companyName, setCompanyName] = useState("");

  const [executing, setExecuting] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [initError, setInitError] = useState<string | null>(null);

  const [envDetected, setEnvDetected] = useState(false);
  const [envChecking, setEnvChecking] = useState(false);
  const [envCheckResult, setEnvCheckResult] = useState<"ok" | "failed" | null>(null);
  const [envUrl, setEnvUrl] = useState<string | null>(null);
  const [envAnonKey, setEnvAnonKey] = useState<string | null>(null);
  const [cloudManaged, setCloudManaged] = useState(false);

  useEffect(() => {
    async function init() {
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
      }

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
      setStep(4);
    } else {
      setCloudManaged(false);
      setConnectionTested(false);
      setStep(2);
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
        setLogs((items) => [...items, "Inicjalizacja przez Edge Function..."]);
        setProgress(60);

        const { data: signInData, error: signInError } = await targetClient.auth.signInWithPassword({
          email: adminEmail,
          password: adminPassword,
        });

        if (signInError || !signInData.session?.access_token) {
          throw new Error(signInError?.message || "Nie udało się zalogować do inicjalizacji.");
        }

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

        setLogs((items) => [...items, "Konfiguracja zakończona pomyślnie."]);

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
      return WIZARD_STEPS.filter((s) => !["type", "connection", "test"].includes(s.id));
    }
    if (installMode === "connect") {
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

  function getEffectiveStep() {
    if (cloudManaged) {
      if (step === 0) return 0;
      if (step === 1) return 4;
      if (step === 2) return 5;
      if (step === 3) return 6;
      return step;
    }
    if (installMode === "connect" && step >= 4) return step + 1;
    return step;
  }

  const visibleSteps = getVisibleSteps();
  const maxStep = installMode === "connect" ? 5 : 6;
  const lastStepBeforeInit = installMode === "connect" ? 4 : 5;
  const isOnInitStep = getEffectiveStep() === 6;

  return {
    step, setStep,
    installMode, setInstallMode,
    sbType, setSbType,
    sbUrl, setSbUrl,
    sbAnonKey, setSbAnonKey,
    sbServiceKey, setSbServiceKey,
    setupToken, setSetupToken,
    connectionTested, setConnectionTested,
    testingConnection, setTestingConnection,
    testError, setTestError,
    dataSource, setDataSource,
    backupFile, setBackupFile,
    selectedBackup, setSelectedBackup,
    availableBackups, setAvailableBackups,
    loadingBackups, setLoadingBackups,
    adminEmail, setAdminEmail,
    adminPassword, setAdminPassword,
    companyName, setCompanyName,
    executing, setExecuting,
    logs, setLogs,
    progress, setProgress,
    initError, setInitError,
    envDetected, setEnvDetected,
    envChecking, setEnvChecking,
    envCheckResult, setEnvCheckResult,
    envUrl, setEnvUrl,
    envAnonKey, setEnvAnonKey,
    cloudManaged, setCloudManaged,
    handleDetectedConnection,
    loadBackups,
    testConnection,
    getPreflightErrorMessage,
    waitForRestoreJob,
    executeSetup,
    handleBackupFileChange,
    getVisibleSteps,
    canProceed,
    getEffectiveStep,
    visibleSteps,
    maxStep,
    lastStepBeforeInit,
    isOnInitStep,
    WIZARD_STEPS,
    RESTORE_POLL_INTERVAL_MS,
    RESTORE_POLL_TIMEOUT_MS,
  };
}
