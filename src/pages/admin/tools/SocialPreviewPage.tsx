import { useState } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Search, Loader2, ExternalLink } from 'lucide-react';

export default function SocialPreviewPage() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<{ title?: string; description?: string; image?: string; url?: string } | null>(null);

  const handleCheck = async () => {
    if (!url.trim()) return;
    setLoading(true);
    setMeta(null);
    try {
      const res = await fetch(`/api/fetch-meta?url=${encodeURIComponent(url)}`);
      const data = await res.json();
      setMeta({
        title: data.title || 'Brak tytułu OG',
        description: data.description || 'Brak opisu OG',
        image: data.image || '',
        url: data.url || url,
      });
    } catch {
      setMeta({ title: 'Nie udało się pobrać metadanych', description: 'Sprawdź czy URL jest poprawny i serwer jest dostępny.', image: '' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <PageHeader title="Podgląd Social Media" description="Sprawdź jak strona wygląda na Facebooku / Twitterze" />

      <SettingsSection title="Sprawdź URL">
        <div className="flex gap-3">
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://twojastrona.pl/blog/artykul"
            className="flex-1"
            onKeyDown={(e) => e.key === 'Enter' && handleCheck()}
          />
          <Button onClick={handleCheck} disabled={loading || !url.trim()}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
            Sprawdź
          </Button>
        </div>
      </SettingsSection>

      {meta && (
        <div className="max-w-md mx-auto mt-8">
          <Card className="overflow-hidden">
            {meta.image && <img src={meta.image} alt="" className="w-full h-48 object-cover" />}
            <div className="p-4">
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">{meta.url ? new URL(meta.url).hostname : ''}</p>
              <h3 className="font-semibold text-sm leading-tight mb-1">{meta.title}</h3>
              <p className="text-xs text-muted-foreground line-clamp-2">{meta.description}</p>
            </div>
          </Card>

          {meta.url && (
            <div className="mt-4 text-center">
              <Button variant="outline" asChild>
                <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="mr-2 h-4 w-4" /> Podgląd na Facebooku
                </a>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
