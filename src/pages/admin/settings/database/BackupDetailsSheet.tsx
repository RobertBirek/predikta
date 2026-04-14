import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Download, Trash2, RotateCcw, Star, AlertTriangle } from "lucide-react";

type BackupFile = {
  id: string;
  name: string;
  created_at: string;
  size_bytes: number | null;
  app_version: string;
  db_schema_version: string;
  compatibility: "compatible" | "incompatible";
  is_default_template: boolean;
  table_count?: number | null;
  row_count?: number | null;
};

type BackupDetailsSheetProps = {
  backup: BackupFile | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDownload: (id: string) => void;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  onSetDefault: (id: string) => void;
  defaultBackupId?: string | null;
  hideSetDefault?: boolean;
};

const COMPAT_STYLES = {
  compatible: { label: "Zgodny", className: "bg-emerald-600 hover:bg-emerald-600 text-white border-transparent" },
  incompatible: { label: "Niezgodny", className: "bg-destructive hover:bg-destructive text-destructive-foreground border-transparent" },
};

export function BackupDetailsSheet({
  backup,
  open,
  onOpenChange,
  onDownload,
  onRestore,
  onDelete,
  onSetDefault,
  defaultBackupId,
  hideSetDefault,
}: BackupDetailsSheetProps) {
  if (!backup) return null;

  const sizeKb = backup.size_bytes ? (backup.size_bytes / 1024).toFixed(1) : "—";
  const created = new Date(backup.created_at).toLocaleString("pl-PL");
  const isDefault = defaultBackupId === backup.id || backup.is_default_template;
  const compat = backup.compatibility;
  const compatCfg = COMPAT_STYLES[compat];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="text-base">Szczegóły kopii zapasowej</SheetTitle>
          <SheetDescription className="font-mono text-xs break-all">{backup.name}</SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-4">
          {/* Core metadata */}
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-muted-foreground text-xs mb-1">Data utworzenia</p>
              <p className="font-medium">{created}</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs mb-1">Rozmiar</p>
              <p className="font-medium">{sizeKb} KB</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs mb-1">Status</p>
              {isDefault ? (
                <Badge variant="default" className="gap-1"><Star className="h-3 w-3" /> Domyślny</Badge>
              ) : (
                <Badge variant="secondary">Zwykły</Badge>
              )}
            </div>
            <div>
              <p className="text-muted-foreground text-xs mb-1">Zgodność</p>
              <Badge className={compatCfg.className}>{compatCfg.label}</Badge>
            </div>
          </div>

          {/* Extended metadata (placeholders) */}
            <div className="grid grid-cols-2 gap-4 text-sm border-t pt-4">
              <div>
                <p className="text-muted-foreground text-xs mb-1">Wersja aplikacji</p>
                <p className="font-medium font-mono text-xs">{backup.app_version}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs mb-1">Wersja schematu</p>
                <p className="font-medium font-mono text-xs">{backup.db_schema_version}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs mb-1">Liczba tabel</p>
                <p className="font-medium">{backup.table_count ?? "—"}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs mb-1">Liczba rekordów</p>
                <p className="font-medium">{backup.row_count ?? "—"}</p>
              </div>
            </div>

          {/* Warning if incompatible */}
          {compat === "incompatible" && (
            <Card className="border-destructive/50">
              <CardContent className="flex items-start gap-2 pt-3 pb-3">
                <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                <p className="text-xs text-destructive">
                  Ten backup jest niezgodny z obecną wersją aplikacji. Przywrócenie może spowodować utratę danych lub błędy.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Actions */}
          <div className="border-t pt-4 space-y-2">
            <Button variant="outline" size="sm" className="w-full justify-start gap-2" onClick={() => onDownload(backup.id)}>
              <Download className="h-4 w-4" /> Pobierz plik
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-start gap-2"
              onClick={() => onRestore(backup.id)}
              disabled={compat === "incompatible"}
            >
              <RotateCcw className="h-4 w-4" /> Przywróć z tego backupu
            </Button>
            {!isDefault && !hideSetDefault && (
              <Button variant="outline" size="sm" className="w-full justify-start gap-2" onClick={() => onSetDefault(backup.id)}>
                <Star className="h-4 w-4" /> Ustaw jako domyślny
              </Button>
            )}
            <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => onDelete(backup.id)}>
              <Trash2 className="h-4 w-4" /> Usuń backup
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
