import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export type SectionVersion = {
  id: string;
  section_id: string;
  content: Record<string, unknown>;
  custom_css: string;
  label: string;
  created_at: string;
};

export async function saveVersion(
  sectionId: string,
  content: Record<string, unknown>,
  customCss: string,
  label?: string,
) {
  const { error } = await supabase.from("section_versions").insert({
    section_id: sectionId,
    content: content as unknown as Json,
    custom_css: customCss,
    label: label || `Wersja z ${new Date().toLocaleString("pl-PL")}`,
  });
  if (error) throw error;
}

export async function fetchVersions(sectionId: string) {
  const { data, error } = await supabase
    .from("section_versions")
    .select("*")
    .eq("section_id", sectionId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as SectionVersion[];
}

export async function deleteVersion(id: string) {
  const { error } = await supabase.from("section_versions").delete().eq("id", id);
  if (error) throw error;
}
