import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

type AdSectionProps = { content: Record<string, unknown>; className?: string };

export default function AdSection({ content }: AdSectionProps) {
  const placementCode = (content.placementCode as string) || 'landing_section_ad';

  return (
    <section className="py-8">
      <div className="container mx-auto px-4">
        <div className="flex justify-center">
          <AdBannerInline code={placementCode} />
        </div>
      </div>
    </section>
  );
}

function AdBannerInline({ code }: { code: string }) {
  const [html, setHtml] = useState('');

  useEffect(() => {
    Promise.all([
      supabase.from('ad_settings' as never).select('is_enabled, adsense_client, hide_for_entitlement').limit(1).maybeSingle() as unknown as { data: Record<string, unknown> | null },
      supabase.from('ad_placements' as never).select('is_enabled, mode, adsense_slot, custom_html').eq('code', code).maybeSingle() as unknown as { data: Record<string, unknown> | null },
    ]).then(([sRes, pRes]) => {
      const s = sRes.data;
      const p = pRes.data;
      if (!s?.is_enabled || !p?.is_enabled) return;

      if (p.mode === 'custom') {
        setHtml(p.custom_html);
      } else if (p.mode === 'adsense' && s.adsense_client) {
        setHtml(`
          <ins class="adsbygoogle"
            style="display:block"
            data-ad-client="${s.adsense_client}"
            data-ad-slot="${p.adsense_slot}"
            data-ad-format="auto"
            data-full-width-responsive="true"></ins>
          <script>(adsbygoogle = window.adsbygoogle || []).push({});</script>
        `);
      }
    });
  }, [code]);

  if (!html) return null;

  return (
    <div className="w-full">
      <p className="mb-1 text-center text-[10px] uppercase tracking-wide text-muted-foreground">Reklama</p>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
