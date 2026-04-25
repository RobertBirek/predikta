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
 * Loguje audit event `branding_theme.imported`.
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

  // Audit log (best-effort — nie blokujemy zapisu jeśli się nie powiedzie)
  try {
    await (supabase.rpc as unknown as (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ error: unknown }>)("log_audit_event", {
      _action: "branding_theme.imported",
      _entity_type: "branding_themes",
      _entity_id: data.id,
      _details: {
        source: "widgetlab",
        target_mode: mapped.source_meta.target_mode,
        original_name: theme.name,
        original_slug: theme.slug,
        theme_type: theme.theme_type,
        is_paired_auto: mapped.is_paired_auto,
        has_typography: Object.keys(mapped.typography_json).length > 0,
        has_spacing: Object.keys(mapped.spacing_json).length > 0,
        has_overrides: Object.keys(mapped.overrides_json).length > 0,
        ignored_fields: mapped.ignored_fields,
      },
      _ip_address: null,
    });
  } catch {
    // ignore — audit best effort
  }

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
