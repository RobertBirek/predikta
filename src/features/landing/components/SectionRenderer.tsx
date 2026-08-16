import { useEffect, useRef, useMemo, useState } from "react";
import { renderSection } from "../utils/dynamicComponent";
import type { LandingSectionRow } from "../types";
import { trackSectionEvent } from "@/features/section-analytics/api";
import { supabase } from "@/integrations/supabase/client";
import AdSection from "../sections/AdSection";

const ANIMATION_CLASSES: Record<string, string> = {
  "fade-up": "animate-fade-up",
  "fade-down": "animate-fade-down",
  "fade-left": "animate-fade-left",
  "fade-right": "animate-fade-right",
  "scale-up": "animate-scale-up",
  "slide-up": "animate-slide-up",
};

type SectionRendererProps = {
  sections: LandingSectionRow[];
};

function pickAbVariant(section: LandingSectionRow): LandingSectionRow {
  const tests = (window as { __abTests?: Record<string, LandingSectionRow[]> }).__abTests?.[section.id];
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
  const { data: user } = supabase.auth.getSession() as unknown as { data: { user?: { id: string } } };
  const userId = user?.user?.id ?? null;
  const [adInterval, setAdInterval] = useState(0);

  useEffect(() => {
    supabase
      .from("ad_settings" as never)
      .select("landing_injection_interval")
      .limit(1)
      .maybeSingle()
      .then((res: { data: { landing_injection_interval: number } | null }) => {
        if (res.data?.landing_injection_interval) setAdInterval(res.data.landing_injection_interval);
      });
  }, []);

  const filtered = useMemo(() => {
    return sections.filter((s) => {
      if (s.password_hash) return false;
      if (s.auth_visibility === "logged_in") return !!userId;
      if (s.auth_visibility === "logged_out") return !userId;
      return true;
    });
  }, [sections, userId]);

  const withAds = useMemo(() => {
    if (adInterval <= 0) return filtered;
    const result: (LandingSectionRow | { _isAd: true })[] = [];
    filtered.forEach((s, idx) => {
      result.push(s);
      if ((idx + 1) % adInterval === 0 && idx < filtered.length - 1) {
        result.push({ _isAd: true } as LandingSectionRow | { _isAd: true });
      }
    });
    return result;
  }, [filtered, adInterval]);

  return (
    <>
      {withAds.map((item, idx) => {
        if ("_isAd" in item) {
          return <AdSection key={`ad-${idx}`} content={{}} />;
        }
        return <SectionRendererItem key={item.id} section={item} />;
      })}
    </>
  );
}

function SectionRendererItem({ section }: { section: LandingSectionRow }) {
  const ref = useRef<HTMLDivElement>(null);
  const tracked = useRef(false);
  const sectionData = useMemo(() => pickAbVariant(section), [section]);

  useEffect(() => {
    if (tracked.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          tracked.current = true;
          trackSectionEvent(section.id, "view").catch(() => {});
          observer.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [section.id]);

  const animationClass = ANIMATION_CLASSES[section.animation ?? ""] || "";

  const classes = [sectionData.custom_css ? `section-${section.id}` : "", animationClass].filter(Boolean).join(" ");

  return (
    <div
      ref={ref}
      className={classes}
      style={{ animationDelay: `${section.animation_delay || 0}ms`, animationFillMode: "both" }}
    >
      {sectionData.custom_css && <style>{sectionData.custom_css}</style>}
      {renderSection(sectionData)}
    </div>
  );
}
