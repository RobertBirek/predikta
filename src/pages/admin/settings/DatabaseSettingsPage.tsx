import { useEffect, useState } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { supabase } from "@/integrations/supabase/client";
import {
  createBackup,
  deleteBackup,
  downloadBackupArchive,
  getRestoreJob,
  listBackups,
  setDefaultBackup,
  startRestore,
  startRestoreFromUpload,
  uploadBackupArchive,
  type BackupListItem,
  type BackupPreflightResult,
} from "@/lib/backupsApi";
import { fetchBootstrapStatus } from "@/lib/bootstrapApi";
import { ArrowRightLeft, Database, HardDrive, RotateCcw } from "lucide-react";
import { notify } from '@/features/shared/helpers/messages';

import { DatabaseBackupsTab } from "./database/DatabaseBackupsTab";
import { DatabaseMigrationTab } from "./database/DatabaseMigrationTab";
import { DatabaseOverviewTab } from "./database/DatabaseOverviewTab";
import { DatabaseRestoreTab } from "./database/DatabaseRestoreTab";

type RestoreSource = { type: "file"; file: File } | { type: "backup"; id: string };

type BackupViewItem = {
  id: string;
  name: string;
  created_at: string;
  size_bytes: number | null;
  app_version: string;
  db_schema_version: string;
  compatibility: "compatible" | "incompatible";
  is_default_template: boolean;
};

const RESTORE_POLL_INTERVAL_MS = 1500;
const RESTORE_POLL_TIMEOUT_MS = 10 * 60 * 1000;

function preflightFailureMessage(preflight: BackupPreflightResult): string {
  if (preflight.errors.length > 0) {
    return preflight.errors.join(" ");
  }

  if (preflight.missing_files.length > 0) {
    return `Brak wymaganych plików: ${preflight.missing_files.join(", ")}`;
  }

  if (preflight.checksum_errors.length > 0) {
    return `Błędna integralność backupu: ${preflight.checksum_errors.join(", ")}`;
  }

  return "Restore zablokowany przez preflight.";
}

export default function DatabaseSettingsPage() {
  const [config, setConfig] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [backups, setBackups] = useState<BackupListItem[]>([]);
  const [defaultBackupId, setDefaultBackupId] = useState<string | null>(null);
  const [backupsLoading, setBackupsLoading] = useState(true);

  const [exporting, setExporting] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);

  const [restoring, setRestoring] = useState(false);
  const [restoreLogs, setRestoreLogs] = useState<string[]>([]);
  const [restoreProgress, setRestoreProgress] = useState(0);

  useEffect(() => {
    void loadConfig();
    void loadBackups();
  }, []);

  async function loadConfig() {
    setLoading(true);
    try {
      const status = await fetchBootstrapStatus();
      setConfig({
        db_type: "current",
        is_initialized: status.status === "ready",
        supabase_url: status.active_connection.supabase_url,
        initialized_at: status.active_connection.initialized_at,
      });
    } catch (error: unknown) {
      notify.error(error instanceof Error ? error.message : "Nie udało się pobrać statusu bazy.");
      setConfig(null);
    } finally {
      setLoading(false);
    }
  }

  async function loadBackups() {
    setBackupsLoading(true);
    try {
      const { backups: items } = await listBackups();
      setBackups(items);
      const selectedDefault = items.find((item) => item.is_default_template) ?? null;
      setDefaultBackupId(selectedDefault?.id ?? null);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Nie udało się pobrać listy backupów.";
      notify.error(message);
      setBackups([]);
      setDefaultBackupId(null);
    } finally {
      setBackupsLoading(false);
    }
  }

  // --- Node API handlers (original) ---

  async function handleExport() {
    setExporting(true);
    try {
      const { backup } = await createBackup();
      notify.success(`Backup utworzony: ${backup.label}`);
      await loadBackups();
    } catch (error: unknown) {
      notify.error(error instanceof Error ? error.message : "Nie udało się utworzyć backupu.");
    } finally {
      setExporting(false);
    }
  }

  async function handleSeed() {
    setSeeding(true);
    try {
      const { error } = await supabase.functions.invoke("db-management", {
        body: { action: "seed", db_type: config?.db_type || "supabase" },
      });
      if (error) {
        throw new Error(error.message);
      }
      notify.success("Dane domyślne załadowane");
      await loadConfig();
    } catch (error: unknown) {
      notify.error(error instanceof Error ? error.message : "Nie udało się załadować danych domyślnych.");
    } finally {
      setSeeding(false);
    }
  }

  async function handleTestConnection() {
    setTestingConnection(true);
    try {
      const status = await fetchBootstrapStatus();
      if (status.status === "ready") {
        notify.success("Połączenie aktywne");
      } else {
        notify.error(status.checks.issues[0]?.message || "Test połączenia nieudany");
      }
    } catch (error: unknown) {
      notify.error(error instanceof Error ? error.message : "Nie udało się przetestować połączenia.");
    } finally {
      setTestingConnection(false);
    }
  }

  async function handleDownloadBackup(backupId: string) {
    try {
      const { blob, fileName } = await downloadBackupArchive(backupId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error: unknown) {
      notify.error(error instanceof Error ? error.message : "Błąd pobierania backupu.");
    }
  }

  async function handleDeleteBackup(backupId: string) {
    await deleteBackup(backupId);
    notify.success("Backup usunięty");
    await loadBackups();
  }

  async function handleSetDefaultBackup(backupId: string) {
    try {
      const { backup } = await setDefaultBackup(backupId);
      setDefaultBackupId(backup.id);
      notify.success("Ustawiono domyślny template backupu.");
      await loadBackups();
    } catch (error: unknown) {
      notify.error(error instanceof Error ? error.message : "Nie udało się ustawić domyślnego backupu.");
    }
  }

  async function waitForRestoreCompletion(jobId: string) {
    const startedAt = Date.now();

    while (Date.now() - startedAt < RESTORE_POLL_TIMEOUT_MS) {
      const { job } = await getRestoreJob(jobId);
      const logs = job.result_json?.logs ?? [];
      if (logs.length > 0) {
        setRestoreLogs(logs);
      }

      if (job.status === "queued") {
        setRestoreProgress(25);
      }

      if (job.status === "running") {
        setRestoreProgress(70);
      }

      if (job.status === "succeeded") {
        setRestoreProgress(100);
        return;
      }

      if (job.status === "failed") {
        throw new Error(job.result_json?.error || "Restore zakończony błędem.");
      }

      await new Promise((resolvePromise) => setTimeout(resolvePromise, RESTORE_POLL_INTERVAL_MS));
    }

    throw new Error("Przekroczono czas oczekiwania na restore job.");
  }

  async function handleRestore(source: RestoreSource) {
    setRestoring(true);
    setRestoreLogs([]);
    setRestoreProgress(10);

    try {
      if (source.type === "file") {
        setRestoreLogs(["Upload archiwum backupu..."]);
        const { upload } = await uploadBackupArchive(source.file);

        if (!upload.preflight.compatible) {
          throw new Error(preflightFailureMessage(upload.preflight));
        }

        setRestoreProgress(35);
        setRestoreLogs((logs) => [...logs, "Tworzenie restore joba z uploadu..."]);

        const { job } = await startRestoreFromUpload(upload.upload_id);
        await waitForRestoreCompletion(job.id);
      } else {
        setRestoreLogs(["Tworzenie restore joba..."]);
        const { job, preflight } = await startRestore(source.id);

        if (!preflight.compatible) {
          throw new Error(preflightFailureMessage(preflight));
        }

        setRestoreProgress(35);
        await waitForRestoreCompletion(job.id);
      }

      notify.success("Przywracanie zakończone pomyślnie.");
      await loadConfig();
      await loadBackups();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Nieznany błąd restore.";
      setRestoreLogs((logs) => [...logs, `Błąd: ${message}`]);
      notify.error(message);
    } finally {
      setRestoring(false);
    }
  }

  if (loading) {
    return <LoadingState />;
  }

  const backupViewItems: BackupViewItem[] = backups.map((backup) => ({
        id: backup.id,
        name: backup.label || backup.backup_key,
        created_at: backup.created_at,
        size_bytes: backup.size_bytes,
        app_version: backup.app_version,
        db_schema_version: backup.db_schema_version,
        compatibility: backup.compatibility,
        is_default_template: backup.is_default_template,
      }));

  return (
    <div className="space-y-6">
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview" className="gap-1.5">
            <Database className="h-4 w-4" /> Przegląd
          </TabsTrigger>
          <TabsTrigger value="backups" className="gap-1.5">
            <HardDrive className="h-4 w-4" /> Kopie zapasowe
          </TabsTrigger>
          <TabsTrigger value="restore" className="gap-1.5">
            <RotateCcw className="h-4 w-4" /> Przywracanie
          </TabsTrigger>
          <TabsTrigger value="migration" className="gap-1.5">
            <ArrowRightLeft className="h-4 w-4" /> Migracja
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <DatabaseOverviewTab
            config={config}
            onExport={handleExport}
            exporting={exporting}
            onSeed={handleSeed}
            seeding={seeding}
            onTestConnection={handleTestConnection}
            testingConnection={testingConnection}
          />
        </TabsContent>

        <TabsContent value="backups">
          <DatabaseBackupsTab
            backups={backupViewItems}
            loading={backupsLoading}
            onExport={handleExport}
            exporting={exporting}
            onDownload={(id) => {
              void handleDownloadBackup(id);
            }}
            onDelete={handleDeleteBackup}
            onRestore={(id) => {
              void handleRestore({ type: "backup", id });
            }}
            defaultBackupId={defaultBackupId}
            onSetDefault={(id) => {
              void handleSetDefaultBackup(id);
            }}
          />
        </TabsContent>

        <TabsContent value="restore">
          <DatabaseRestoreTab
            backups={backupViewItems}
            onRestore={handleRestore}
            restoring={restoring}
            restoreLogs={restoreLogs}
            restoreProgress={restoreProgress}
          />
        </TabsContent>

        <TabsContent value="migration">
          <DatabaseMigrationTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
