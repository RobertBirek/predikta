import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { AlertTriangle, Upload, RotateCcw, Loader2, FileJson } from "lucide-react";

type BackupFile = {
  name: string;
  created_at?: string;
  metadata?: { size?: number };
};

type DatabaseRestoreTabProps = {
  backups: BackupFile[];
  onRestore: (source: { type: "file"; file: File } | { type: "backup"; name: string }) => Promise<void>;
  restoring: boolean;
  restoreLogs: string[];
  restoreProgress: number;
};

export function DatabaseRestoreTab({
  backups,
  onRestore,
  restoring,
  restoreLogs,
  restoreProgress,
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

  function selectBackup(name: string) {
    setSelectedBackup(name);
    setSource("backup");
    setUploadedFile(null);
  }

  async function handleConfirm() {
    if (source === "file" && uploadedFile) {
      await onRestore({ type: "file", file: uploadedFile });
    } else if (source === "backup" && selectedBackup) {
      await onRestore({ type: "backup", name: selectedBackup });
    }
    setShowConfirm(false);
  }

  const canRestore = (source === "file" && uploadedFile) || (source === "backup" && selectedBackup);

  // Show progress during restore
  if (restoring) {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Przywracanie danych</CardTitle>
            <CardDescription>Trwa przywracanie — nie zamykaj przeglądarki.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Progress value={restoreProgress} className="h-2" />
            <div className="bg-muted rounded-lg p-4 max-h-48 overflow-y-auto space-y-1 font-mono text-xs">
              {restoreLogs.map((log, i) => (
                <div key={i} className="text-muted-foreground">{log}</div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Warning */}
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

      {/* Upload file */}
      <Card className={source === "file" ? "border-primary ring-1 ring-primary/20" : ""}>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10">
              <Upload className="h-5 w-5 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base">Wgraj plik backupu</CardTitle>
              <CardDescription>Prześlij plik JSON z poprzedniego eksportu</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <Label htmlFor="restore-file">Plik backupu (.json)</Label>
            <Input id="restore-file" type="file" accept=".json" onChange={handleFileChange} />
            {uploadedFile && (
              <Badge variant="secondary" className="gap-1">
                <FileJson className="h-3 w-3" />
                {uploadedFile.name} ({(uploadedFile.size / 1024).toFixed(1)} KB)
              </Badge>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Select from list */}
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
              {backups.map((b) => (
                <div
                  key={b.name}
                  className={`flex items-center justify-between p-2.5 rounded-md text-sm cursor-pointer transition-colors ${
                    selectedBackup === b.name
                      ? "bg-primary/10 border border-primary/30"
                      : "hover:bg-muted border border-transparent"
                  }`}
                  onClick={() => selectBackup(b.name)}
                >
                  <span className="font-mono text-xs truncate flex-1 mr-3">{b.name}</span>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {b.created_at ? new Date(b.created_at).toLocaleString("pl-PL") : ""}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Restore button */}
      <div className="flex justify-end">
        <Button
          variant="destructive"
          disabled={!canRestore}
          onClick={() => setShowConfirm(true)}
        >
          <RotateCcw className="mr-2 h-4 w-4" /> Przywróć dane
        </Button>
      </div>

      <ConfirmDialog
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Przywrócić dane z backupu?"
        description="Ta operacja nadpisze istniejące dane w bazie. Upewnij się, że posiadasz aktualną kopię zapasową obecnych danych."
        onConfirm={handleConfirm}
        loading={restoring}
        confirmLabel="Przywróć"
      />
    </div>
  );
}
