import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { LandingSectionRow, SectionPage } from "./types";

type LandingSectionInsert = Database["public"]["Tables"]["landing_sections"]["Insert"];
type LandingSectionUpdate = Database["public"]["Tables"]["landing_sections"]["Update"];

export async function fetchSections(page: SectionPage): Promise<LandingSectionRow[]> {
  const { data, error } = await supabase
    .from("landing_sections")
    .select("*")
    .eq("page", page)
    .order("sort_order", { ascending: true });

  if (error) throw error;
  return (data ?? []) as unknown as LandingSectionRow[];
}

export async function saveSection(
  id: string,
  updates: Partial<
    Pick<
      LandingSectionRow,
      | "content"
      | "is_published"
      | "page"
      | "sort_order"
      | "component_code"
      | "component_fields"
      | "custom_css"
      | "publish_at"
      | "translations"
      | "animation"
      | "animation_delay"
      | "password_hash"
    >
  >,
): Promise<void> {
  const { error } = await supabase
    .from("landing_sections")
    .update({ ...updates, updated_at: new Date().toISOString() } as unknown as LandingSectionUpdate)
    .eq("id", id);

  if (error) throw error;
}

export async function cloneSection(id: string, page: SectionPage): Promise<LandingSectionRow> {
  const { data: original } = await supabase.from("landing_sections").select("*").eq("id", id).single();

  if (!original) throw new Error("Sekcja nie znaleziona");

  const { data: maxOrder } = await supabase
    .from("landing_sections")
    .select("sort_order")
    .eq("page", page)
    .order("sort_order", { ascending: false })
    .limit(1);

  const nextOrder = (maxOrder?.[0]?.sort_order ?? -1) + 1;

  const { data, error } = await supabase
    .from("landing_sections")
    .insert({
      page,
      section_type: original.section_type,
      sort_order: nextOrder,
      content: original.content,
      is_published: false,
    })
    .select()
    .single();

  if (error) throw error;
  return data as unknown as LandingSectionRow;
}

export async function createSection(
  section: Pick<LandingSectionRow, "page" | "section_type" | "sort_order" | "content">,
): Promise<LandingSectionRow> {
  const { data, error } = await supabase
    .from("landing_sections")
    .insert(section as unknown as LandingSectionInsert)
    .select()
    .single();

  if (error) throw error;
  return data as unknown as LandingSectionRow;
}

export async function deleteSection(id: string): Promise<void> {
  const { error } = await supabase.from("landing_sections").delete().eq("id", id);
  if (error) throw error;
}

export async function reorderSections(page: SectionPage, orderedIds: string[]): Promise<void> {
  const updates = orderedIds.map((id, index) => ({
    id,
    page,
    sort_order: index,
    updated_at: new Date().toISOString(),
  }));

  const { error } = await supabase.from("landing_sections").upsert(updates as unknown as LandingSectionInsert[]);
  if (error) throw error;
}
