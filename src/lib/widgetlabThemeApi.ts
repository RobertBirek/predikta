import { supabase } from "@/integrations/supabase/client";
import {
  mapWidgetLabToBrandingTheme,
  type ImportTargetMode,
  type WidgetLabTheme,
} from "./widgetlabThemeMapper";

export interface ImportResult {
  id: string;
  name: string;
  ignored_fields: string[];
  is_paired_auto: boolean;
  has_extended_data: boolean;
}

/**
 * Tworzy nowy wpis w `branding_themes` na podstawie sparsowanego motywu WidgetLab.
 * Przy kolizji nazwy doklejany jest sufix " (import N)".
 */
export async function importWidgetLabTheme(
  theme: WidgetLabTheme,
  target: ImportTargetMode,
): Promise<ImportResult> {
  const mapped = mapWidgetLabToBrandingTheme(theme, target);

  // Sprawdź kolizje nazwy
  const finalName = await resolveUniqueName(mapped.name);

  const insertPayload = {
    name: finalName,
    description: mapped.description || `Zaimportowano z WidgetLab (${theme.theme_type})`,
    tokens_json: mapped.tokens_json,
    typography_json: mapped.typography_json as unknown as Record<string, unknown>,
    spacing_json: mapped.spacing_json,
    overrides_json: mapped.overrides_json,
    border_radius: mapped.border_radius ?? "0.5rem",
    box_shadow: mapped.box_shadow ?? "none",
    is_default: false,
    source: "widgetlab",
    source_meta: mapped.source_meta as unknown as Record<string, unknown>,
  };

  const { data, error } = await supabase
    .from("branding_themes")
    .insert(insertPayload as never)
    .select("id, name")
    .single();

  if (error) throw error;
  if (!data) throw new Error("Nie udało się zapisać motywu");

  return {
    id: data.id,
    name: data.name,
    ignored_fields: mapped.ignored_fields,
    is_paired_auto: mapped.is_paired_auto,
    has_extended_data: mapped.has_extended_data,
  };
}

async function resolveUniqueName(baseName: string): Promise<string> {
  const { data } = await supabase
    .from("branding_themes")
    .select("name")
    .ilike("name", `${baseName}%`);

  const taken = new Set((data ?? []).map((r) => r.name));
  if (!taken.has(baseName)) return baseName;
  let i = 2;
  while (taken.has(`${baseName} (import ${i})`)) i++;
  return `${baseName} (import ${i})`;
}
