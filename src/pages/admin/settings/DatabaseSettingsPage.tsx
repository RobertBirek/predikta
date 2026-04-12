import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { Database, Cloud, Server, Download, Upload, RefreshCw, Loader2, CheckCircle2, AlertTriangle, Trash2 } from "lucide-react";

export default function DatabaseSettingsPage() {
  const [config, setConfig] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);
  const [showSeedConfirm, setShowSeedConfirm] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [backups, setBackups] = useState<any[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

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
    const { data } = await supabase.storage.from("backups").list("", { limit: 50, sortBy: { column: "created_at", order: "desc" } });
    setBackups(data ?? []);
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

  async function handleImport() {
    if (!backupFile) return;
    setImporting(true);
    try {
      const text = await backupFile.text();
      const backupData = JSON.parse(text);
      const { data, error } = await supabase.functions.invoke("db-management", {
        body: { action: "import-data", backup_data: backupData },
      });
      if (error) throw new Error(error.message);
      toast.success(`Przywrócono ${data.tablesRestored} tabel, ${data.totalRows} rekordów`);
      setBackupFile(null);
      setShowRestoreConfirm(false);
      loadConfig();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setImporting(false);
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
      setShowSeedConfirm(false);
      loadConfig();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSeeding(false);
    }
  }

  async function downloadBackup(name: string) {
    const { data, error } = await supabase.storage.from("backups").download(name);
    if (error) { toast.error("Błąd pobierania"); return; }
    const url = URL.createObjectURL(data);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDeleteBackup() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.storage.from("backups").remove([deleteTarget]);
      if (error) throw new Error(error.message);
      toast.success("Backup usunięty");
      setDeleteTarget(null);
      loadBackups();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      {/* Connection Status */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {config?.db_type === "current" ? (
                <Server className="h-5 w-5 text-primary" />
              ) : config?.db_type === "supabase" ? (
                <Cloud className="h-5 w-5 text-primary" />
              ) : (
                <Database className="h-5 w-5 text-primary" />
              )}
              <div>
                <CardTitle className="text-base">Połączenie z bazą danych</CardTitle>
                <CardDescription>
                  {config?.db_type === "current"
                    ? "Aktualna baza (Lovable Cloud)"
                    : config?.db_type === "supabase"
                    ? "Zewnętrzny projekt Supabase"
                    : "Serwer PostgreSQL"}
                </CardDescription>
              </div>
            </div>
            <Badge variant={config?.is_initialized ? "default" : "destructive"} className="gap-1">
              {config?.is_initialized ? <><CheckCircle2 className="h-3 w-3" /> Aktywne</> : "Nieskonfigurowane"}
            </Badge>
          </div>
        </CardHeader>
        {config && (
          <CardContent className="text-sm text-muted-foreground space-y-1">
            {config.db_type === "postgres" && config.external_host && (
              <p>Host: <span className="font-mono text-foreground">{config.external_host}:{config.external_port}</span></p>
            )}
            {config.db_type === "supabase" && config.supabase_url && (
              <p>URL: <span className="font-mono text-foreground">{config.supabase_url}</span></p>
            )}
            {config.initialized_at && (
              <p>Zainicjalizowano: {new Date(config.initialized_at).toLocaleString("pl-PL")}</p>
            )}
          </CardContent>
        )}
      </Card>

      {/* Backup */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Backup danych</CardTitle>
              <CardDescription>Eksportuj dane do pliku JSON</CardDescription>
            </div>
            <Button onClick={handleExport} disabled={exporting} size="sm">
              {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              Eksportuj
            </Button>
          </div>
        </CardHeader>
        {backups.length > 0 && (
          <CardContent>
            <div className="space-y-1">
              {backups.slice(0, 10).map((b) => {
                const sizeKb = b.metadata?.size ? (b.metadata.size / 1024).toFixed(1) : null;
                const created = b.created_at ? new Date(b.created_at).toLocaleString("pl-PL") : null;
                return (
                  <div key={b.name} className="flex items-center justify-between text-sm py-2 border-b last:border-0">
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1 mr-3">
                      <span className="font-mono text-xs truncate">{b.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {created && <>{created}</>}
                        {sizeKb && <> · {sizeKb} KB</>}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button variant="outline" size="sm" onClick={() => downloadBackup(b.name)} className="gap-1.5">
                        <Download className="h-3.5 w-3.5" />
                        Pobierz
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(b.name)} className="text-destructive hover:text-destructive hover:bg-destructive/10">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        )}
      </Card>

      {/* Restore */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive" />
            <div>
              <CardTitle className="text-base">Przywracanie danych</CardTitle>
              <CardDescription>Wgraj plik backupu JSON, aby przywrócić dane</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="restore-file">Plik backupu (.json)</Label>
            <Input id="restore-file" type="file" accept=".json" onChange={(e) => setBackupFile(e.target.files?.[0] || null)} />
          </div>
          {backupFile && (
            <Button onClick={() => setShowRestoreConfirm(true)} variant="destructive" size="sm">
              <Upload className="mr-2 h-4 w-4" /> Przywróć dane
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Seed */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Dane domyślne</CardTitle>
              <CardDescription>Załaduj standardowe uprawnienia, ustawienia i konfigurację</CardDescription>
            </div>
            <Button onClick={() => setShowSeedConfirm(true)} variant="outline" size="sm">
              <RefreshCw className="mr-2 h-4 w-4" /> Załaduj seed
            </Button>
          </div>
        </CardHeader>
      </Card>

      <ConfirmDialog
        open={showRestoreConfirm}
        onOpenChange={setShowRestoreConfirm}
        title="Przywrócić dane z backupu?"
        description="Ta operacja nadpisze istniejące dane w bazie. Zalecamy wykonanie backupu przed przywróceniem."
        onConfirm={handleImport}
        loading={importing}
        confirmLabel="Przywróć"
      />

      <ConfirmDialog
        open={showSeedConfirm}
        onOpenChange={setShowSeedConfirm}
        title="Załadować dane domyślne?"
        description="Zostaną dodane brakujące uprawnienia, ustawienia rejestracji i konfiguracja brandingu."
        onConfirm={handleSeed}
        loading={seeding}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Usunąć backup?"
        description={`Plik "${deleteTarget}" zostanie trwale usunięty. Tej operacji nie można cofnąć.`}
        onConfirm={handleDeleteBackup}
        loading={deleting}
        confirmLabel="Usuń"
      />
    </div>
  );
}
