import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Download, Trash2, RotateCcw, Star } from "lucide-react";

type BackupFile = {
  name: string;
  created_at?: string;
  metadata?: { size?: number };
};

type BackupDetailsSheetProps = {
  backup: BackupFile | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDownload: (name: string) => void;
  onRestore: (name: string) => void;
  onDelete: (name: string) => void;
  onSetDefault: (name: string) => void;
  defaultBackup?: string | null;
};

export function BackupDetailsSheet({
  backup,
  open,
  onOpenChange,
  onDownload,
  onRestore,
  onDelete,
  onSetDefault,
  defaultBackup,
}: BackupDetailsSheetProps) {
  if (!backup) return null;

  const sizeKb = backup.metadata?.size ? (backup.metadata.size / 1024).toFixed(1) : "—";
  const created = backup.created_at ? new Date(backup.created_at).toLocaleString("pl-PL") : "—";
  const isDefault = defaultBackup === backup.name;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="text-base">Szczegóły kopii zapasowej</SheetTitle>
          <SheetDescription className="font-mono text-xs break-all">{backup.name}</SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-4">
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
              <Badge variant="outline">Do weryfikacji</Badge>
            </div>
          </div>

          <div className="border-t pt-4 space-y-2">
            <Button variant="outline" size="sm" className="w-full justify-start gap-2" onClick={() => onDownload(backup.name)}>
              <Download className="h-4 w-4" /> Pobierz plik
            </Button>
            <Button variant="outline" size="sm" className="w-full justify-start gap-2" onClick={() => onRestore(backup.name)}>
              <RotateCcw className="h-4 w-4" /> Przywróć z tego backupu
            </Button>
            {!isDefault && (
              <Button variant="outline" size="sm" className="w-full justify-start gap-2" onClick={() => onSetDefault(backup.name)}>
                <Star className="h-4 w-4" /> Ustaw jako domyślny
              </Button>
            )}
            <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => onDelete(backup.name)}>
              <Trash2 className="h-4 w-4" /> Usuń backup
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
