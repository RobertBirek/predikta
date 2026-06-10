import { useEffect, useRef, useMemo, useState } from 'react';
import { renderSection } from '../utils/dynamicComponent';
import type { LandingSectionRow } from '../types';
import { trackSectionEvent } from '@/features/section-analytics/api';
import { supabase } from '@/integrations/supabase/client';
import AdSection from '../sections/AdSection';

const ANIMATION_CLASSES: Record<string, string> = {
  'fade-up': 'animate-fade-up',
  'fade-down': 'animate-fade-down',
  'fade-left': 'animate-fade-left',
  'fade-right': 'animate-fade-right',
  'scale-up': 'animate-scale-up',
  'slide-up': 'animate-slide-up',
};

type SectionRendererProps = {
  sections: LandingSectionRow[];
};

function pickAbVariant(section: LandingSectionRow): LandingSectionRow {
  const tests = (window as any).__abTests?.[section.id];
  if (!tests || !tests.length) return section;
  return tests[0];
}

export default function SectionRenderer({ sections }: SectionRendererProps) {
  const now = new Date().toISOString();
  const published = sections.filter((s) => {
    if (!s.is_published) return false;
    if (s.publish_at && s.publish_at > now) return false;
    return true;
  });

  if (published.length === 0) return null;

  return <SectionRendererInner sections={published} />;
}

function SectionRendererInner({ sections }: { sections: LandingSectionRow[] }) {
  const { data: user } = supabase.auth.getSession() as any;
  const userId = user?.user?.id ?? null;
  const [adInterval, setAdInterval] = useState(0);
  const [passwordSections, setPasswordSections] = useState<Set<string>>(new Set());

  useEffect(() => {
    supabase.from('ad_settings' as never).select('landing_injection_interval').limit(1).maybeSingle().then((res: any) => {
      if (res.data?.landing_injection_interval) setAdInterval(res.data.landing_injection_interval);
    });
  }, []);

  const handlePasswordUnlock = (sectionId: string) => {
    setPasswordSections((prev) => new Set(prev).add(sectionId));
  };

  const filtered = useMemo(() => {
    return sections.filter((s) => {
      if (s.auth_visibility === 'logged_in') return !!userId;
      if (s.auth_visibility === 'logged_out') return !userId;
      return true;
    });
  }, [sections, userId]);

  const withAds = useMemo(() => {
    if (adInterval <= 0) return filtered;
    const result: (LandingSectionRow | { _isAd: true })[] = [];
    filtered.forEach((s, idx) => {
      result.push(s);
      if ((idx + 1) % adInterval === 0 && idx < filtered.length - 1) {
        result.push({ _isAd: true } as any);
      }
    });
    return result;
  }, [filtered, adInterval]);

  return (
    <>
      {withAds.map((item, idx) => {
        if ('_isAd' in item) {
          return <AdSection key={`ad-${idx}`} content={{}} />;
        }
        return <SectionRendererItem key={item.id} section={item} onPasswordUnlock={handlePasswordUnlock} isPasswordUnlocked={passwordSections.has(item.id)} />;
      })}
    </>
  );
}

function SectionRendererItem({ section, onPasswordUnlock, isPasswordUnlocked }: { section: LandingSectionRow; onPasswordUnlock: (id: string) => void; isPasswordUnlocked: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const tracked = useRef(false);
  const sectionData = useMemo(() => pickAbVariant(section), [section]);
  const [password, setPassword] = useState('');
  const [wrongPassword, setWrongPassword] = useState(false);

  useEffect(() => {
    if (tracked.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        tracked.current = true;
        trackSectionEvent(section.id, 'view').catch(() => {});
        observer.disconnect();
      }
    }, { threshold: 0.3 });
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [section.id]);

  const animationClass = ANIMATION_CLASSES[section.animation] || '';

  const classes = [
    sectionData.custom_css ? `section-${section.id}` : '',
    animationClass,
  ].filter(Boolean).join(' ');

  if (section.password_hash && !isPasswordUnlocked) {
    return (
      <div ref={ref} className={classes}>
        {sectionData.custom_css && <style>{sectionData.custom_css}</style>}
        <div className="py-24 flex items-center justify-center bg-muted/20">
          <div className="text-center space-y-4 max-w-sm mx-auto px-4">
            <h3 className="text-xl font-semibold">Ta sekcja jest chroniona</h3>
            <p className="text-sm text-muted-foreground">Wprowadź hasło aby wyświetlić zawartość.</p>
            <div className="flex gap-2 justify-center">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="border rounded px-3 py-2 text-sm"
                placeholder="Hasło"
              />
              <button
                onClick={() => {
                  if (password === section.password_hash) {
                    onPasswordUnlock(section.id);
                  } else {
                    setWrongPassword(true);
                    setTimeout(() => setWrongPassword(false), 2000);
                  }
                }}
                className="bg-primary text-primary-foreground px-4 py-2 rounded text-sm"
              >
                Odblokuj
              </button>
            </div>
            {wrongPassword && <p className="text-xs text-destructive">Nieprawidłowe hasło</p>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={classes}
      style={{ animationDelay: `${section.animation_delay || 0}ms`, animationFillMode: 'both' }}
    >
      {sectionData.custom_css && <style>{sectionData.custom_css}</style>}
      {renderSection(sectionData)}
    </div>
  );
}
