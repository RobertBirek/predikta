import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

type AdSettings = { is_enabled: boolean; adsense_client: string; hide_for_entitlement: string };
type AdPlacement = { is_enabled: boolean; mode: 'adsense' | 'custom'; adsense_slot: string; custom_html: string };

const ADSENSE_SCRIPT_ID = 'adsbygoogle-sdk';

/** Wstrzykuje HTML reklamy wraz z wykonaniem zawartych <script> (innerHTML ich nie uruchamia). */
function injectHtmlWithScripts(container: HTMLElement, html: string) {
  container.innerHTML = html;
  const scripts = Array.from(container.querySelectorAll('script'));
  for (const old of scripts) {
    const s = document.createElement('script');
    for (const attr of Array.from(old.attributes)) s.setAttribute(attr.name, attr.value);
    s.text = old.textContent ?? '';
    old.replaceWith(s);
  }
}

/**
 * Baner reklamowy dla darmowej wersji. Renderuje się tylko gdy reklamy są włączone,
 * placement aktywny, a użytkownik NIE ma entitlementu wyłączającego reklamy.
 */
export default function AdBanner({ code = 'user_bottom' }: { code?: string }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<AdSettings | null>(null);
  const [placement, setPlacement] = useState<AdPlacement | null>(null);
  const [hidden, setHidden] = useState(true);
  const customRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [{ data: s }, { data: p }] = await Promise.all([
        supabase.from('ad_settings' as never).select('is_enabled, adsense_client, hide_for_entitlement').limit(1).maybeSingle() as unknown as Promise<{ data: AdSettings | null }>,
        supabase.from('ad_placements' as never).select('is_enabled, mode, adsense_slot, custom_html').eq('code', code).maybeSingle() as unknown as Promise<{ data: AdPlacement | null }>,
      ]);
      if (!active) return;

      if (!s?.is_enabled || !p?.is_enabled) { setHidden(true); return; }

      // Gatowanie entitlementem: ukryj reklamy posiadaczom entitlementu hide_for_entitlement
      if (s.hide_for_entitlement && user?.id) {
        const { data: keys } = (await supabase.rpc('get_active_entitlement_keys' as never, { _user_id: user.id } as never)) as unknown as { data: string[] | null };
        if (!active) return;
        if ((keys ?? []).includes(s.hide_for_entitlement)) { setHidden(true); return; }
      }

      setSettings(s);
      setPlacement(p);
      setHidden(false);
    })();
    return () => { active = false; };
  }, [code, user?.id]);

  // AdSense: załaduj SDK raz i wypchnij slot
  useEffect(() => {
    if (hidden || !settings || !placement || placement.mode !== 'adsense' || !settings.adsense_client) return;
    if (!document.getElementById(ADSENSE_SCRIPT_ID)) {
      const s = document.createElement('script');
      s.id = ADSENSE_SCRIPT_ID;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(settings.adsense_client)}`;
      document.head.appendChild(s);
    }
    try {
      ((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle ||= []).push({});
    } catch {
      // SDK jeszcze nie gotowe — push wykona się po załadowaniu
    }
  }, [hidden, settings, placement]);

  // Tryb custom: wstrzyknij kod (z wykonaniem skryptów)
  useEffect(() => {
    if (hidden || !placement || placement.mode !== 'custom' || !customRef.current) return;
    injectHtmlWithScripts(customRef.current, placement.custom_html);
  }, [hidden, placement]);

  if (hidden || !settings || !placement) return null;

  return (
    <div className="mt-4 border-t pt-4" aria-label="Reklama">
      <p className="mb-1 text-center text-[10px] uppercase tracking-wide text-muted-foreground">Reklama</p>
      {placement.mode === 'adsense' ? (
        <ins
          className="adsbygoogle"
          style={{ display: 'block' }}
          data-ad-client={settings.adsense_client}
          data-ad-slot={placement.adsense_slot}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      ) : (
        <div ref={customRef} />
      )}
    </div>
  );
}
