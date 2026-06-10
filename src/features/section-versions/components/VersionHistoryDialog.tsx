import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { fetchVersions, deleteVersion, type SectionVersion } from '@/features/section-versions/api';
import { Clock, RotateCcw, Trash2 } from 'lucide-react';

type VersionHistoryDialogProps = {
  sectionId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestore: (content: Record<string, unknown>, customCss: string) => void;
};

export default function VersionHistoryDialog({ sectionId, open, onOpenChange, onRestore }: VersionHistoryDialogProps) {
  const [versions, setVersions] = useState<SectionVersion[]>([]);

  useEffect(() => {
    if (!open || !sectionId) return;
    fetchVersions(sectionId).then(setVersions);
  }, [open, sectionId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Historia wersji</DialogTitle>
          <DialogDescription>Przywracaj poprzednie wersje treści sekcji.</DialogDescription>
        </DialogHeader>

        <div className="space-y-2 max-h-80 overflow-y-auto">
          {versions.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">Brak zapisanych wersji.</p>
          ) : (
            versions.map((v) => (
              <Card key={v.id} className="p-3 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm truncate">{v.label}</p>
                    <p className="text-xs text-muted-foreground">{new Date(v.created_at).toLocaleString('pl-PL')}</p>
                  </div>
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { onRestore(v.content, v.custom_css); onOpenChange(false); }}>
                    <RotateCcw className="h-3 w-3" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => deleteVersion(v.id).then(() => setVersions(versions.filter((x) => x.id !== v.id)))}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </Card>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
