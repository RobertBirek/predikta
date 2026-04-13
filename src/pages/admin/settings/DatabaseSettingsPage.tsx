import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Database, HardDrive, RotateCcw, ArrowRightLeft } from "lucide-react";
import { DatabaseOverviewTab } from "./database/DatabaseOverviewTab";
import { DatabaseBackupsTab } from "./database/DatabaseBackupsTab";
import { DatabaseRestoreTab } from "./database/DatabaseRestoreTab";
import { DatabaseMigrationTab } from "./database/DatabaseMigrationTab";

export default function DatabaseSettingsPage() {
  const [config, setConfig] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [backups, setBackups] = useState<any[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);

  // Restore state
  const [restoring, setRestoring] = useState(false);
  const [restoreLogs, setRestoreLogs] = useState<string[]>([]);
  const [restoreProgress, setRestoreProgress] = useState(0);

  useEffect(() => {
    loadConfig();
    loadBackups();
  }, []);

  async function loadConfig() {
    setLoading(true);
    const { data } = await supabase.functions.invoke("db-management", {
      body: { action: "status" },
    });
    setConfig(data?.config ?? null);
    setLoading(false);
  }

  async function loadBackups() {
    setBackupsLoading(true);
    const { data } = await supabase.storage.from("backups").list("", {
      limit: 50,
      sortBy: { column: "created_at", order: "desc" },
    });
    setBackups(data ?? []);
    setBackupsLoading(false);
  }

  async function handleExport() {
    setExporting(true);
    try {
      const { data, error } = await supabase.functions.invoke("db-management", {
        body: { action: "export-data" },
      });
      if (error) throw new Error(error.message);
      toast.success(`Backup utworzony: ${data.tablesExported} tabel, ${data.totalRows} rekordów`);
      loadBackups();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setExporting(false);
    }
  }

  async function handleSeed() {
    setSeeding(true);
    try {
      const { data, error } = await supabase.functions.invoke("db-management", {
        body: { action: "seed", db_type: config?.db_type || "supabase" },
      });
      if (error) throw new Error(error.message);
      toast.success("Dane domyślne załadowane");
      loadConfig();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSeeding(false);
    }
  }

  async function handleTestConnection() {
    setTestingConnection(true);
    try {
      const { data, error } = await supabase.functions.invoke("db-management", {
        body: { action: "test-connection", db_type: config?.db_type || "current" },
      });
      if (error) throw new Error(error.message);
      if (data?.success) {
        toast.success(data.message || "Połączenie aktywne");
      } else {
        toast.error(data?.error || "Test połączenia nieudany");
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setTestingConnection(false);
    }
  }

  async function downloadBackup(name: string) {
    const { data, error } = await supabase.storage.from("backups").download(name);
    if (error) {
      toast.error("Błąd pobierania");
      return;
    }
    const url = URL.createObjectURL(data);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function deleteBackup(name: string) {
    const { error } = await supabase.storage.from("backups").remove([name]);
    if (error) throw new Error(error.message);
    toast.success("Backup usunięty");
    loadBackups();
  }

  async function handleRestore(source: { type: "file"; file: File } | { type: "backup"; name: string }) {
    setRestoring(true);
    setRestoreLogs([]);
    setRestoreProgress(10);
    try {
      let backupData: any;
      if (source.type === "file") {
        setRestoreLogs((l) => [...l, "Wczytywanie pliku..."]);
        const text = await source.file.text();
        backupData = JSON.parse(text);
      } else {
        setRestoreLogs((l) => [...l, `Pobieranie backupu: ${source.name}...`]);
        const { data, error } = await supabase.storage.from("backups").download(source.name);
        if (error) throw new Error(error.message);
        const text = await data.text();
        backupData = JSON.parse(text);
      }

      setRestoreProgress(30);
      setRestoreLogs((l) => [...l, "Przywracanie danych..."]);

      const { data, error } = await supabase.functions.invoke("db-management", {
        body: { action: "import-data", backup_data: backupData },
      });
      if (error) throw new Error(error.message);

      setRestoreProgress(100);
      const logs = data?.logs ?? [];
      logs.forEach((log: string) => setRestoreLogs((l) => [...l, log]));
      setRestoreLogs((l) => [...l, `✅ Przywrócono ${data.tablesRestored} tabel, ${data.totalRows} rekordów`]);
      toast.success(`Przywrócono ${data.tablesRestored} tabel, ${data.totalRows} rekordów`);
      loadConfig();
    } catch (err: any) {
      setRestoreLogs((l) => [...l, `❌ Błąd: ${err.message}`]);
      toast.error(err.message);
    } finally {
      setRestoring(false);
    }
  }

  if (loading) return <LoadingState />;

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
            backups={backups}
            loading={backupsLoading}
            onExport={handleExport}
            exporting={exporting}
            onDownload={downloadBackup}
            onDelete={deleteBackup}
            onRestore={(name) => handleRestore({ type: "backup", name })}
          />
        </TabsContent>

        <TabsContent value="restore">
          <DatabaseRestoreTab
            backups={backups}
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
