import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

type SitemapEntry = { loc: string; lastmod?: string; priority?: string };

function SitemapXml({ entries, host }: { entries: SitemapEntry[]; host: string }) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.map((e) => `  <url>
    <loc>${host}${e.loc}</loc>
    ${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}
    ${e.priority ? `<priority>${e.priority}</priority>` : ''}
  </url>`).join('\n')}
</urlset>`;

  return (
    <pre tabIndex={0} className="mx-auto max-w-2xl overflow-auto rounded-lg border bg-card p-6 text-xs font-mono">
      {xml}
    </pre>
  );
}

export default function SitemapPage() {
  const [host, setHost] = useState('');
  const [entries, setEntries] = useState<SitemapEntry[]>([]);

  useEffect(() => {
    setHost(window.location.origin);

    const staticEntries: SitemapEntry[] = [
      { loc: '/', priority: '1.0' },
      { loc: '/funkcje', priority: '0.9' },
      { loc: '/cennik', priority: '0.9' },
      { loc: '/kontakt', priority: '0.7' },
      { loc: '/blog', priority: '0.8' },
    ];

    supabase.from('blog_posts').select('slug, updated_at').eq('is_published', true).then(({ data }) => {
      const blogEntries = (data ?? []).map((p) => ({
        loc: `/blog/${encodeURIComponent(p.slug)}`,
        lastmod: p.updated_at && Number.isFinite(Date.parse(p.updated_at)) ? new Date(p.updated_at).toISOString().slice(0,10) : undefined,
        priority: '0.6',
      }));
      setEntries([...staticEntries, ...blogEntries]);
    });
  }, []);

  return (
    <div className="container mx-auto px-4 py-16">
      <h1 className="text-2xl font-bold mb-2">Sitemap</h1>
      <p className="text-sm text-muted-foreground mb-6">
        Ten plik jest dostępny pod adresem <code className="text-xs bg-muted px-1 rounded">{host}/sitemap.xml</code>
      </p>
      <SitemapXml entries={entries} host={host} />
    </div>
  );
}
