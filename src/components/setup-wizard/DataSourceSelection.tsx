import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Database, Upload, Building2, FileJson, Loader2 } from "lucide-react";
import type { BackupListItem } from "@/lib/backupsApi";

type DataSourceSelectionProps = {
  dataSource: "default" | "backup-list" | "upload" | null;
  backupFile: File | null;
  loadingBackups: boolean;
  availableBackups: BackupListItem[];
  selectedBackup: string | null;
  onSelectSource: (source: "default" | "backup-list" | "upload") => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSelectBackup: (id: string) => void;
};

export default function DataSourceSelection({
  dataSource, backupFile, loadingBackups, availableBackups, selectedBackup,
  onSelectSource, onFileChange, onSelectBackup,
}: DataSourceSelectionProps) {
  return (
    <div className="grid grid-cols-1 gap-3">
      <Card
        className={`cursor-pointer transition-all hover:border-primary ${dataSource === "default" ? "border-primary ring-2 ring-primary/20" : ""}`}
        onClick={() => onSelectSource("default")}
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

      <Card
        className={`cursor-pointer transition-all hover:border-primary ${dataSource === "upload" ? "border-primary ring-2 ring-primary/20" : ""}`}
        onClick={() => onSelectSource("upload")}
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
              <Input type="file" accept=".tar.gz,.tgz,application/gzip,application/x-gzip" onChange={onFileChange} />
              {backupFile && (
                <div className="space-y-2">
                  <Badge variant="secondary" className="gap-1">
                    <FileJson className="h-3 w-3" />
                    {backupFile.name} ({(backupFile.size / 1024).toFixed(1)} KB)
                  </Badge>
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

      <Card
        className={`cursor-pointer transition-all hover:border-primary ${dataSource === "backup-list" ? "border-primary ring-2 ring-primary/20" : ""}`}
        onClick={() => onSelectSource("backup-list")}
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
                    onClick={(e) => { e.stopPropagation(); onSelectBackup(b.id); }}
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
  );
}
