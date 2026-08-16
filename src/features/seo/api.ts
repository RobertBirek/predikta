import { supabase } from "@/integrations/supabase/client";
import type { SeoSettings } from "./types";

export async function fetchSeoSettings(): Promise<SeoSettings[]> {
  const { data, error } = await supabase.from("seo_settings").select("*");
  if (error) throw error;
  return (data ?? []) as SeoSettings[];
}

export async function saveSeoSetting(page: string, settings: Partial<SeoSettings>): Promise<void> {
  const { error } = await supabase.from("seo_settings").upsert({ page, ...settings });
  if (error) throw error;
}
