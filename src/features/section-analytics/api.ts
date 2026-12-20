import { supabase } from "@/integrations/supabase/client";
import { isTrackingConsentGranted } from "@/lib/cookieConsent";
import { requestId } from "@/lib/requestId";

const PAGE_SIZE = 50;

export async function trackSectionEvent(sectionId: string, eventType: "view" | "click") {
  if (!isTrackingConsentGranted()) return;

  await supabase.from("section_analytics").insert({
    section_id: sectionId,
    event_type: eventType,
  });
}

export async function trackPage(page: string, event_type: "view" | "click") {
  if (!isTrackingConsentGranted()) return;
  try {
    let session_id = sessionStorage.getItem("session_id");
    if (!session_id) {
      session_id = requestId();
      sessionStorage.setItem("session_id", session_id);
    }
    await supabase.from("page_analytics").insert({ page, event_type, session_id });
  } catch {
    /* Analityka jest opcjonalna. */
  }
}

export async function fetchPageAnalytics(offset: number) {
  // Pierwszy wiersz z GROUPING SETS zawiera sumy dla wszystkich adresów.
  // Jedna sesja może występować na wielu podstronach.
  const first = offset === 0;
  const end = offset + PAGE_SIZE + (first ? 1 : 0);
  const { data, error } = await supabase
    .rpc("page_counts")
    .order("page", { ascending: true, nullsFirst: true })
    .range(offset, end);
  if (error) throw error;
  if (first && data?.[0]?.page !== null) throw new Error("Brak podsumowania statystyk.");
  const rows = first ? data.slice(1) : data;
  return {
    totals: first ? data[0] : null,
    rows: rows.slice(0, PAGE_SIZE),
    next: rows.length > PAGE_SIZE ? end : undefined,
  };
}

export async function fetchSectionAnalytics(offset: number) {
  const { data: sections, error } = await supabase
    .from("landing_sections")
    .select("id,page,section_type")
    .order("page")
    .order("sort_order")
    .order("id")
    .range(offset, offset + PAGE_SIZE);
  if (error) throw error;
  if (!sections.length) return { rows: [], next: undefined };
  const rows = sections.slice(0, PAGE_SIZE);
  const result = await supabase.rpc("section_counts").in(
    "section_id",
    rows.map((s) => s.id),
  );
  if (result.error) throw result.error;
  const byId = new Map(result.data.map((row) => [row.section_id, row]));
  return {
    rows: rows.map((section) => ({
      ...section,
      views: byId.get(section.id)?.views ?? 0,
      clicks: byId.get(section.id)?.clicks ?? 0,
    })),
    next: sections.length > PAGE_SIZE ? offset + PAGE_SIZE : undefined,
  };
}
