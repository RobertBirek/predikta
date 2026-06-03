import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import {
  AlertTriangle, Upload, RotateCcw, Loader2, FileJson, CheckCircle2,
  XCircle, Clock, Shield, Users, Settings, Key, HardDrive, Mail, CircleDot, RefreshCw,
} from "lucide-react";
import type { RestoreJobListItem } from "@/lib/backupsApi";

type BackupFile = {
  id: string;
  name: string;
  created_at: string;
  size_bytes: number | null;
  compatibility: "compatible" | "incompatible";
};

type DatabaseRestoreTabProps = {
  backups: BackupFile[];
  onRestore: (source: { type: "file"; file: File } | { type: "backup"; id: string }) => Promise<void>;
  restoring: boolean;
  restoreLogs: string[];
  restoreProgress: number;
  restoreJobs: RestoreJobListItem[];
  restoreJobsLoading: boolean;
  onRefreshRestoreJobs: () => Promise<void>;
};

const COMPATIBILITY_CONFIG = {
  compatible: { label: "Zgodny", variant: "default" as const, className: "bg-emerald-600 hover:bg-emerald-600" },
  incompatible: { label: "Niezgodny", variant: "destructive" as const, className: "" },
};

const RESTORE_STATUS_CONFIG = {
  queued: { label: "W kolejce", variant: "secondary" as const, className: "" },
  running: { label: "W toku", variant: "secondary" as const, className: "" },
  succeeded: { label: "Sukces", variant: "default" as const, className: "bg-emerald-600 hover:bg-emerald-600" },
  failed: { label: "Błąd", variant: "destructive" as const, className: "" },
};

type RestoreStage = "validation" | "import" | "verification" | "completion";

const RESTORE_STAGES: { id: RestoreStage; label: string }[] = [
  { id: "validation", label: "Walidacja danych" },
  { id: "import", label: "Import danych" },
  { id: "verification", label: "Weryfikacja integralności" },
  { id: "completion", label: "Zakończenie" },
];

function getStageStatus(progress: number, stageIndex: number): "pending" | "running" | "done" {
  const thresholds = [25, 60, 85, 100];
  if (progress >= thresholds[stageIndex]) return "done";
  if (stageIndex === 0 && progress > 0) return "running";
  if (stageIndex > 0 && progress >= thresholds[stageIndex - 1]) return "running";
  return "pending";
}

function StageIcon({ status }: { status: "pending" | "running" | "done" }) {
  if (status === "done") return <CheckCircle2 className="h-4 w-4 text-primary" />;
  if (status === "running") return <Loader2 className="h-4 w-4 animate-spin text-primary" />;
  return <CircleDot className="h-4 w-4 text-muted-foreground/40" />;
}

export function DatabaseRestoreTab({
  backups,
  onRestore,
  restoring,
  restoreLogs,
  restoreProgress,
  restoreJobs,
  restoreJobsLoading,
  onRefreshRestoreJobs,
}: DatabaseRestoreTabProps) {
  const [source, setSource] = useState<"file" | "backup" | null>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [selectedBackup, setSelectedBackup] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      setUploadedFile(file);
      setSource("file");
      setSelectedBackup(null);
    }
  }

  function selectBackup(id: string) {
    setSelectedBackup(id);
    setSource("backup");
    setUploadedFile(null);
  }

  async function handleConfirm() {
    if (source === "file" && uploadedFile) {
      await onRestore({ type: "file", file: uploadedFile });
    } else if (source === "backup" && selectedBackup) {
      await onRestore({ type: "backup", id: selectedBackup });
    }
    setShowConfirm(false);
  }

  const canRestore = (source === "file" && uploadedFile) || (source === "backup" && selectedBackup);
  const selectedBackupData = source === "backup" ? backups.find((item) => item.id === selectedBackup) ?? null : null;
  const selectedName = source === "file" ? uploadedFile?.name : selectedBackupData?.name;
  const compatibility = source === "file"
    ? ("compatible" as const)
    : selectedBackupData?.compatibility ?? null;

  function renderRestoreHistory() {
    return (
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">Historia przywracania</CardTitle>
              <CardDescription>Ostatnie operacje restore i ich wynik.</CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={restoreJobsLoading}
              onClick={() => { void onRefreshRestoreJobs(); }}
            >
              {restoreJobsLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Odśwież
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {restoreJobsLoading && restoreJobs.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Ładowanie historii restore...
            </div>
          ) : restoreJobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Brak historii przywracania.</p>
          ) : (
            <div className="space-y-2">
              {restoreJobs.map((job) => {
                const status = RESTORE_STATUS_CONFIG[job.status];
                const backupName = job.backup_label || job.backup_key || job.backup_id;
                const logs = job.result_json?.logs ?? [];
                const lastLog = job.result_json?.error || logs.at(-1);
                const timestamp = job.finished_at || job.started_at || job.requested_at;

                return (
                  <div key={job.id} className="rounded-lg border p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <p className="truncate font-mono text-xs text-foreground">{backupName}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(timestamp).toLocaleString("pl-PL")}
                        </p>
                      </div>
                      <Badge variant={status.variant} className={`w-fit ${status.className}`}>
                        {status.label}
                      </Badge>
                    </div>
                    {lastLog && (
                      <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{lastLog}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  if (restoring) {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Przywracanie danych</CardTitle>
            <CardDescription>Trwa przywracanie - nie zamykaj przeglądarki.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-0">
              {RESTORE_STAGES.map((stage, idx) => {
                const status = getStageStatus(restoreProgress, idx);
                return (
                  <div key={stage.id} className="flex items-start gap-3">
                    <div className="flex flex-col items-center">
                      <StageIcon status={status} />
                      {idx < RESTORE_STAGES.length - 1 && (
                        <div className={`w-px h-6 ${status === "done" ? "bg-primary" : "bg-border"}`} />
                      )}
                    </div>
                    <span className={`text-sm pb-4 ${status === "done" ? "text-foreground font-medium" : status === "running" ? "text-primary font-medium" : "text-muted-foreground"}`}>
                      {stage.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="bg-muted rounded-lg p-4 max-h-48 overflow-y-auto space-y-1 font-mono text-xs">
              {restoreLogs.map((log, i) => (
                <div key={i} className="text-muted-foreground">{log}</div>
              ))}
            </div>
          </CardContent>
        </Card>
        {renderRestoreHistory()}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="border-destructive/50">
        <CardContent className="flex items-start gap-3 pt-4">
          <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-sm text-destructive">Operacja destrukcyjna</p>
            <p className="text-sm text-muted-foreground mt-1">
              Przywracanie danych nadpisze istniejące rekordy w bazie. Zalecamy wykonanie backupu przed przywróceniem.
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-primary" /> Co obejmuje restore
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-sm text-muted-foreground">
            {[
              { icon: Settings, label: "Konfiguracja i ustawienia aplikacji" },
              { icon: Key, label: "Uprawnienia i role" },
              { icon: Users, label: "Profile użytkowników i grupy" },
              { icon: Shield, label: "Reguły rejestracji" },
              { icon: HardDrive, label: "Pliki storage (poza bucketem backups)" },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-2">
                <Icon className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>{label}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <XCircle className="h-4 w-4 text-muted-foreground" /> Czego restore nie obejmuje
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-sm text-muted-foreground">
            {[
              { icon: Key, label: "Hasła użytkowników" },
              { icon: Clock, label: "Tokeny sesji i aktywne sesje" },
              { icon: Mail, label: "Konfiguracja SMTP (hasło)" },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-2">
                <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>{label}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="border-amber-500/50 bg-amber-50/50 dark:bg-amber-950/20">
        <CardContent className="flex items-start gap-3 pt-4">
          <Users className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-sm text-amber-700 dark:text-amber-300">Sesje użytkowników</p>
            <p className="text-sm text-muted-foreground mt-1">
              Po przywróceniu danych użytkownicy mogą wymagać ponownego logowania. Aktywne sesje mogą zostać unieważnione.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card className={source === "file" ? "border-primary ring-1 ring-primary/20" : ""}>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10">
              <Upload className="h-5 w-5 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base">Wgraj plik backupu</CardTitle>
              <CardDescription>Prześlij archiwum backupu (.tar.gz)</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <Label htmlFor="restore-file">Plik backupu (.tar.gz / .tgz)</Label>
            <Input id="restore-file" type="file" accept=".tar.gz,.tgz,application/gzip,application/x-gzip" onChange={handleFileChange} />
            {uploadedFile && (
              <Badge variant="secondary" className="gap-1">
                <FileJson className="h-3 w-3" />
                {uploadedFile.name} ({(uploadedFile.size / 1024).toFixed(1)} KB)
              </Badge>
            )}
          </div>
        </CardContent>
      </Card>

      {backups.length > 0 && (
        <Card className={source === "backup" ? "border-primary ring-1 ring-primary/20" : ""}>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <RotateCcw className="h-5 w-5 text-primary" />
              </div>
              <div>
                <CardTitle className="text-base">Wybierz z istniejących backupów</CardTitle>
                <CardDescription>Przywróć dane z jednej z zapisanych kopii</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {backups.map((b) => {
                const compat = b.compatibility;
                const cfg = COMPATIBILITY_CONFIG[compat];
                return (
                  <div
                    key={b.id}
                    className={`flex items-center justify-between p-2.5 rounded-md text-sm cursor-pointer transition-colors ${
                      selectedBackup === b.id
                        ? "bg-primary/10 border border-primary/30"
                        : "hover:bg-muted border border-transparent"
                    }`}
                    onClick={() => selectBackup(b.id)}
                  >
                    <span className="font-mono text-xs truncate flex-1 mr-3">{b.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant={cfg.variant} className={`text-[10px] px-1.5 py-0 ${cfg.className}`}>{cfg.label}</Badge>
                      <span className="text-xs text-muted-foreground">
                        {new Date(b.created_at).toLocaleString("pl-PL")}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {canRestore && selectedName && (
        <Card className="bg-muted/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Podsumowanie przed przywróceniem</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              <span className="text-muted-foreground">Źródło:</span>
              <span className="font-medium font-mono text-xs">{selectedName}</span>
              {source === "file" && uploadedFile && (
                <>
                  <span className="text-muted-foreground">Rozmiar:</span>
                  <span className="font-medium">{(uploadedFile.size / 1024).toFixed(1)} KB</span>
                </>
              )}
              {source === "backup" && selectedBackup && (
                <>
                  <span className="text-muted-foreground">Data:</span>
                  <span className="font-medium">
                    {selectedBackupData ? new Date(selectedBackupData.created_at).toLocaleString("pl-PL") : "—"}
                  </span>
                </>
              )}
              <span className="text-muted-foreground">Zgodność:</span>
              <span>
                <Badge
                  variant={compatibility ? COMPATIBILITY_CONFIG[compatibility].variant : "secondary"}
                  className={`text-[10px] px-1.5 py-0 ${compatibility ? COMPATIBILITY_CONFIG[compatibility].className : ""}`}
                >
                  {compatibility ? COMPATIBILITY_CONFIG[compatibility].label : "—"}
                </Badge>
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex justify-end">
        <Button
          variant="destructive"
          disabled={!canRestore || compatibility === "incompatible"}
          onClick={() => setShowConfirm(true)}
        >
          <RotateCcw className="mr-2 h-4 w-4" /> Przywróć dane
        </Button>
      </div>

      <ConfirmDialog
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Przywrócić dane z backupu?"
        description="Ta operacja nadpisze istniejące dane w bazie, w tym konfigurację, uprawnienia, profile i grupy. Aktywne sesje użytkowników mogą zostać unieważnione - użytkownicy będą musieli zalogować się ponownie. Upewnij się, że posiadasz aktualną kopię zapasową obecnych danych."
        onConfirm={handleConfirm}
        loading={restoring}
        confirmLabel="Przywróć"
      />

      {renderRestoreHistory()}
    </div>
  );
}
