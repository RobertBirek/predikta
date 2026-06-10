import { useEffect, useState } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { Copy, Upload, Loader2, Check } from 'lucide-react';
import { notify } from '@/features/shared/helpers/messages';

type MediaManagerSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (url: string) => void;
};

export default function MediaManagerSheet({ open, onOpenChange, onSelect }: MediaManagerSheetProps) {
  const [files, setFiles] = useState<{ name: string; url: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    supabase.storage.from('branding').list('public', { limit: 100, sortBy: { column: 'created_at', order: 'desc' } })
      .then(({ data, error }) => {
        if (error) return;
        const bucketUrl = supabase.storage.from('branding').getPublicUrl('').data.publicUrl.replace(/\/$/, '');
        setFiles((data ?? []).map((f) => ({
          name: f.name,
          url: `${bucketUrl}/public/${f.name}`,
        })));
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { if (open) load(); }, [open]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { error } = await supabase.storage.from('branding').upload(`public/${file.name}`, file, { upsert: true });
      if (error) throw error;
      notify.success('Plik przesłany');
      load();
    } catch (err) {
      notify.error('Błąd przesyłania');
    } finally {
      setUploading(false);
    }
  };

  const handleCopy = async (url: string) => {
    await navigator.clipboard.writeText(url);
    setCopied(url);
    notify.success('URL skopiowany');
    setTimeout(() => setCopied(null), 2000);
  };

  const handleSelect = (url: string) => {
    onSelect(url);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Media</SheetTitle>
          <SheetDescription>Przeglądaj i przesyłaj obrazy. Kliknij by użyć w sekcji.</SheetDescription>
        </SheetHeader>

        <div className="mt-4 mb-4">
          <label className="flex cursor-pointer items-center justify-center rounded-lg border-2 border-dashed p-4 text-sm text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors">
            {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
            {uploading ? 'Przesyłanie...' : 'Kliknij by przesłać obraz'}
            <input type="file" accept="image/*" className="hidden" onChange={handleUpload} disabled={uploading} />
          </label>
        </div>

        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : files.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-8">Brak plików. Prześlij pierwszy obraz.</p>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            {files.map((f) => (
              <div key={f.name} className="group relative cursor-pointer rounded-lg border overflow-hidden" onClick={() => handleSelect(f.url)}>
                <img src={f.url} alt={f.name} className="h-24 w-full object-cover" />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100">
                  <button type="button" className="rounded bg-white/90 p-1 text-xs" onClick={(e) => { e.stopPropagation(); handleCopy(f.url); }}>
                    {copied === f.url ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  </button>
                </div>
                <p className="truncate px-1 text-[10px] text-muted-foreground">{f.name}</p>
              </div>
            ))}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
