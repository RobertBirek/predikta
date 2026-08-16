import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type MenuItem = {
  id: string;
  location: "navbar" | "footer";
  label: string;
  href: string;
  sort_order: number;
  is_external: boolean;
};

export async function fetchMenuItems(): Promise<MenuItem[]> {
  const { data, error } = await supabase.from("landing_menu").select("*").order("sort_order");
  if (error) throw error;
  return (data ?? []) as unknown as MenuItem[];
}

export async function createMenuItem(
  item: Pick<MenuItem, "location" | "label" | "href" | "is_external">,
): Promise<MenuItem> {
  const { data, error } = await supabase.from("landing_menu").insert(item).select().single();
  if (error) throw error;
  return data as unknown as MenuItem;
}

export async function deleteMenuItem(id: string): Promise<void> {
  const { error } = await supabase.from("landing_menu").delete().eq("id", id);
  if (error) throw error;
}

export async function reorderMenuItems(orderedIds: string[]): Promise<void> {
  const updates = orderedIds.map((id, index) => ({ id, sort_order: index }));
  const { error } = await supabase
    .from("landing_menu")
    .upsert(updates as unknown as Database["public"]["Tables"]["landing_menu"]["Insert"][]);
  if (error) throw error;
}
