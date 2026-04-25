import { z } from "zod";

/**
 * Walidacja i mapowanie motywów eksportowanych z WidgetLab (schema_version 1.0)
 * do struktury tabeli `branding_themes` w Core Admin Panel.
 *
 * MVP: importuje wyłącznie kolory + border_radius + box_shadow.
 * Pola typografii, spacingu, component overrides oraz custom_css są
 * świadomie ignorowane (zwracane w `ignored_fields` aby UI mogło ostrzec).
 */

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const hexColor = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, { message: "Nieprawidłowy kolor HEX" });

const colorsSchema = z
  .record(z.string(), hexColor)
  .refine((c) => typeof c["primary"] === "string", {
    message: "Brak wymaganego koloru 'primary' w tokens.colors",
  })
  .refine((c) => typeof c["background"] === "string", {
    message: "Brak wymaganego koloru 'background' w tokens.colors",
  });

export const WidgetLabThemeSchema = z.object({
  schema_version: z.literal("1.0", {
    errorMap: () => ({ message: "Wymagane schema_version: '1.0'" }),
  }),
  name: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[a-z0-9-_]+$/i, { message: "Slug może zawierać tylko litery, cyfry, '-' i '_'" }),
  description: z.string().max(500).optional().default(""),
  theme_type: z.enum(["light", "dark", "custom"]),
  source_type: z.string().max(60).optional(),
  tokens: z.object({
    colors: colorsSchema,
    typography: z.unknown().optional(),
    spacing: z.unknown().optional(),
    radius: z.record(z.string(), z.string()).optional(),
    borders: z.unknown().optional(),
    shadows: z.record(z.string(), z.string()).optional(),
    componentOverrides: z.unknown().optional(),
  }),
  custom_css: z.string().optional(),
});

export type WidgetLabTheme = z.infer<typeof WidgetLabThemeSchema>;

export type ImportTargetMode = "light" | "dark" | "both";

/**
 * Mapowanie semantycznych kluczy WidgetLab → pola tokens_json branding_themes
 * (light variant). Klucze prefiksowane 'dark_' są stosowane analogicznie.
 */
const COLOR_KEY_MAP: Record<string, string> = {
  primary: "primary_color",
  secondary: "secondary_color",
  background: "background_color",
  foreground: "foreground_color",
  muted: "muted_color",
  border: "border_color",
  destructive: "destructive_color",
  // shadcn extras — częściowe mapowanie (CAP nie ma osobnych pól dla card/popover/ring/input)
  accent: "sidebar_hover_color",
  "accent-foreground": "sidebar_foreground_hover_color",
  "muted-foreground": "sidebar_muted_foreground_color",
  // chart palette (jeśli WidgetLab użyje takich kluczy)
  "chart-1": "chart_1_color",
  "chart-2": "chart_2_color",
  "chart-3": "chart_3_color",
  "chart-4": "chart_4_color",
  "chart-5": "chart_5_color",
};

const KNOWN_TOKEN_GROUPS = new Set([
  "colors",
  "typography",
  "spacing",
  "radius",
  "borders",
  "shadows",
  "componentOverrides",
]);

const IGNORED_TOP_LEVEL_OPTIONAL = new Set(["custom_css", "source_type"]);

export interface MapResult {
  /** Nazwa motywu (z opcjonalnym suffixem przy kolizji — dorzucany w API) */
  name: string;
  description: string;
  tokens_json: Record<string, string>;
  border_radius: string | null;
  box_shadow: string | null;
  /** Lista pól z WidgetLab świadomie pominiętych w MVP */
  ignored_fields: string[];
  /** Czy motyw zawiera dane typograficzne / overrides (komunikat dla użytkownika) */
  has_extended_data: boolean;
}

function applyColorSet(
  target: Record<string, string>,
  colors: Record<string, string>,
  prefix: "" | "dark_",
): string[] {
  const skipped: string[] = [];
  for (const [key, value] of Object.entries(colors)) {
    const mapped = COLOR_KEY_MAP[key];
    if (!mapped) {
      skipped.push(`tokens.colors.${key}`);
      continue;
    }
    const finalKey = prefix === "dark_" ? `dark_${mapped.replace(/^dark_/, "")}` : mapped;
    target[finalKey] = value;
  }
  return skipped;
}

/**
 * Mapuje sparsowany motyw WidgetLab na payload do `branding_themes`.
 * Strategia mapowania (target):
 *  - `light`  → wypełnia tylko pola light
 *  - `dark`   → wypełnia tylko pola dark
 *  - `both`   → wypełnia oba zestawy tymi samymi kolorami (neutralny custom)
 */
export function mapWidgetLabToBrandingTheme(
  theme: WidgetLabTheme,
  target: ImportTargetMode,
): MapResult {
  const tokens_json: Record<string, string> = {};
  const skipped: string[] = [];

  if (target === "light" || target === "both") {
    skipped.push(...applyColorSet(tokens_json, theme.tokens.colors, ""));
  }
  if (target === "dark" || target === "both") {
    skipped.push(...applyColorSet(tokens_json, theme.tokens.colors, "dark_"));
  }

  // Border radius (preferuj 'md', potem 'DEFAULT', potem pierwszy)
  let border_radius: string | null = null;
  if (theme.tokens.radius) {
    border_radius =
      theme.tokens.radius.md ??
      theme.tokens.radius.DEFAULT ??
      Object.values(theme.tokens.radius)[0] ??
      null;
  }

  // Box shadow (preferuj 'md', potem 'DEFAULT', potem pierwszy)
  let box_shadow: string | null = null;
  if (theme.tokens.shadows) {
    box_shadow =
      theme.tokens.shadows.md ??
      theme.tokens.shadows.DEFAULT ??
      Object.values(theme.tokens.shadows)[0] ??
      null;
  }

  // Ignorowane sekcje (świadomie poza MVP)
  const ignored_fields = [...new Set(skipped)];
  let has_extended_data = false;

  for (const group of Object.keys(theme.tokens)) {
    if (!KNOWN_TOKEN_GROUPS.has(group)) {
      ignored_fields.push(`tokens.${group}`);
      continue;
    }
    if (group === "typography" && theme.tokens.typography) {
      ignored_fields.push("tokens.typography");
      has_extended_data = true;
    }
    if (group === "spacing" && theme.tokens.spacing) {
      ignored_fields.push("tokens.spacing");
      has_extended_data = true;
    }
    if (group === "borders" && theme.tokens.borders) {
      ignored_fields.push("tokens.borders");
    }
    if (group === "componentOverrides" && theme.tokens.componentOverrides) {
      ignored_fields.push("tokens.componentOverrides");
      has_extended_data = true;
    }
  }

  for (const k of IGNORED_TOP_LEVEL_OPTIONAL) {
    if ((theme as unknown as Record<string, unknown>)[k]) {
      ignored_fields.push(k);
      if (k === "custom_css") has_extended_data = true;
    }
  }

  return {
    name: theme.name.trim(),
    description: (theme.description ?? "").trim(),
    tokens_json,
    border_radius,
    box_shadow,
    ignored_fields: [...new Set(ignored_fields)].sort(),
    has_extended_data,
  };
}

/** Bezpieczne parsowanie tekstu JSON i walidacja zod. */
export function parseWidgetLabJson(input: string): {
  ok: true;
  theme: WidgetLabTheme;
} | {
  ok: false;
  error: string;
} {
  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch (e) {
    return { ok: false, error: `Nieprawidłowy JSON: ${(e as Error).message}` };
  }
  const result = WidgetLabThemeSchema.safeParse(raw);
  if (!result.success) {
    const first = result.error.issues[0];
    const path = first.path.join(".");
    return { ok: false, error: path ? `${path}: ${first.message}` : first.message };
  }
  return { ok: true, theme: result.data };
}

/** Domyślny tryb importu na bazie theme_type WidgetLab. */
export function defaultTargetMode(theme: WidgetLabTheme): ImportTargetMode {
  if (theme.theme_type === "light") return "light";
  if (theme.theme_type === "dark") return "dark";
  return "both";
}
