import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { isTrackingConsentGranted } from "@/lib/cookieConsent";

export type SectionAnalyticsSummary = {
  section_id: string;
  section_type: string;
  page: string;
  views: number;
  clicks: number;
};

export async function trackSectionEvent(
  sectionId: string,
  eventType: "view" | "click",
  metadata?: Record<string, unknown>,
) {
  if (!isTrackingConsentGranted()) return;

  await supabase.from("section_analytics").insert({
    section_id: sectionId,
    event_type: eventType,
    metadata: metadata as unknown as Json | undefined,
  });
}

export async function fetchSectionAnalytics(page?: string) {
  let query = supabase.from("section_analytics").select("section_id, event_type");

  if (page) {
    query = query.eq("section_id", page);
  }

  const { data, error } = await query;
  if (error) throw error;

  const counts: Record<string, { views: number; clicks: number }> = {};
  for (const row of data ?? []) {
    if (!counts[row.section_id]) counts[row.section_id] = { views: 0, clicks: 0 };
    if (row.event_type === "view") counts[row.section_id].views++;
    if (row.event_type === "click") counts[row.section_id].clicks++;
  }
  return counts;
}
