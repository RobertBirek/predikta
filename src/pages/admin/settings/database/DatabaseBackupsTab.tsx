import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { BackupDetailsSheet } from "./BackupDetailsSheet";
import { Table, TableHeader, TableHead, TableRow, TableBody, TableCell } from "@/components/ui/table";
import { Download, Trash2, Plus, Loader2, Star, Database } from "lucide-react";

type BackupFile = {
  name: string;
  created_at?: string;
  metadata?: { size?: number };
};

type DatabaseBackupsTabProps = {
  backups: BackupFile[];
  loading: boolean;
  onExport: () => Promise<void>;
  exporting: boolean;
  onDownload: (name: string) => void;
  onDelete: (name: string) => Promise<void>;
  onRestore: (name: string) => void;
  defaultBackup?: string | null;
  onSetDefault?: (name: string) => void;
};

export function DatabaseBackupsTab({
  backups,
  loading,
  onExport,
  exporting,
  onDownload,
  onDelete,
  onRestore,
  defaultBackup,
  onSetDefault,
}: DatabaseBackupsTabProps) {
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedBackup, setSelectedBackup] = useState<BackupFile | null>(null);

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {backups.length > 0 ? `${backups.length} kopii zapasowych` : "Brak kopii zapasowych"}
        </p>
        <Button onClick={onExport} disabled={exporting} size="sm">
          {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
          Utwórz backup
        </Button>
      </div>

      {backups.length === 0 ? (
        <EmptyState
          title="Brak kopii zapasowych"
          description="Utwórz pierwszą kopię zapasową, aby zabezpieczyć dane."
          icon={<Database className="h-8 w-8" />}
          action={
            <Button onClick={onExport} disabled={exporting} size="sm">
              <Plus className="mr-2 h-4 w-4" /> Utwórz backup
            </Button>
          }
        />
      ) : (
        <div className="border rounded-lg">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nazwa</TableHead>
                <TableHead>Data</TableHead>
                <TableHead>Rozmiar</TableHead>
                <TableHead className="w-24">Status</TableHead>
                <TableHead className="w-32 text-right">Akcje</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {backups.map((b) => {
                const sizeKb = b.metadata?.size ? (b.metadata.size / 1024).toFixed(1) : "—";
                const created = b.created_at ? new Date(b.created_at).toLocaleString("pl-PL") : "—";
                const isDefault = defaultBackup === b.name;

                return (
                  <TableRow
                    key={b.name}
                    className="cursor-pointer"
                    onClick={() => setSelectedBackup(b)}
                  >
                    <TableCell className="font-mono text-xs max-w-[200px] truncate">{b.name}</TableCell>
                    <TableCell className="text-sm">{created}</TableCell>
                    <TableCell className="text-sm">{sizeKb} KB</TableCell>
                    <TableCell>
                      {isDefault && (
                        <Badge variant="default" className="gap-1 text-xs"><Star className="h-3 w-3" /> Domyślny</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="sm" onClick={() => onDownload(b.name)} title="Pobierz">
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive hover:bg-destructive/10"
                          onClick={() => setDeleteTarget(b.name)}
                          title="Usuń"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <BackupDetailsSheet
        backup={selectedBackup}
        open={!!selectedBackup}
        onOpenChange={(open) => { if (!open) setSelectedBackup(null); }}
        onDownload={onDownload}
        onRestore={onRestore}
        onDelete={(name) => { setSelectedBackup(null); setDeleteTarget(name); }}
        onSetDefault={(name) => { onSetDefault?.(name); setSelectedBackup(null); }}
        defaultBackup={defaultBackup}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Usunąć kopię zapasową?"
        description={`Plik "${deleteTarget}" zostanie trwale usunięty. Tej operacji nie można cofnąć.`}
        onConfirm={handleDelete}
        loading={deleting}
        confirmLabel="Usuń"
      />
    </div>
  );
}
