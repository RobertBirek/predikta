import { z } from "zod";

/**
 * Walidacja i mapowanie motywów eksportowanych z WidgetLab (schema_version 1.1)
 * do struktury tabeli `branding_themes` w Core Admin Panel.
 *
 * v1.1 dodaje:
 *  - sidebar-* kolory (mapowane do natywnych pól sidebar w branding_settings)
 *  - status colors: success/warning/info/overlay (zapisywane w overrides_json.global)
 *  - rozszerzone borders (borderWidthDefault/Strong, borderStyleDefault)
 *  - zIndex i motion (zapisywane w overrides_json.global)
 *  - rozszerzone componentOverrides z aliasami (radius→borderRadius, shadow→boxShadow, paddingX/Y, fontWeight, borderColor)
 *  - płaską typografię z fontFamilyHeading
 *  - extended radius scale (xs/sm/md/lg/xl/2xl/full)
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

// Typography schema akceptuje OBA kształty:
//  - zagnieżdżony: { fontFamily: { sans: "Inter", mono: "JetBrains" } }
//  - płaski:      { fontFamily: "Inter", fontFamilyMono: "JetBrains", fontSize: "16px" }
const typographyShape = z.record(z.string(), z.unknown());

// Spacing: prosty słownik string→string
const spacingShape = z.record(z.string(), z.string().max(50));

// Component overrides: { component: { property: value } }
const overridesShape = z.record(z.string(), z.record(z.string(), z.string().max(500)));

// Borders: { color?, width?, borderWidthDefault?, borderWidthStrong?, borderStyleDefault? }
const bordersShape = z
  .object({
    color: hexColor.optional(),
    width: z.string().max(50).optional(),
    borderWidthDefault: z.string().max(50).optional(),
    borderWidthStrong: z.string().max(50).optional(),
    borderStyleDefault: z.string().max(50).optional(),
  })
  .partial();

// zIndex: słownik nazwa→wartość liczbowa (string)
const zIndexShape = z.record(z.string(), z.string().max(20));

// motion: { durations?: {...}, easings?: {...} }
const motionShape = z
  .object({
    durations: z.record(z.string(), z.string().max(40)).optional(),
    easings: z.record(z.string(), z.string().max(120)).optional(),
  })
  .partial();

export const WidgetLabThemeSchema = z.object({
  schema_version: z.literal("1.1", {
    errorMap: () => ({ message: "Wymagane schema_version: '1.1'" }),
  }),
  name: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[a-z0-9-_]+$/i, { message: "Slug może zawierać tylko litery, cyfry, '-' i '_'" }),
  description: z.string().max(500).optional().default(""),
  theme_type: z.enum(["light", "dark", "custom", "paired"]),
  source_type: z.string().max(60).optional(),
  tokens: z.object({
    colors: colorsSchema,
    dark: z.object({ colors: colorsSchema }).optional(),
    typography: typographyShape.optional(),
    spacing: spacingShape.optional(),
    radius: z.record(z.string(), z.string().max(50)).optional(),
    borders: bordersShape.optional(),
    shadows: z.record(z.string(), z.string().max(500)).optional(),
    zIndex: zIndexShape.optional(),
    motion: motionShape.optional(),
    componentOverrides: overridesShape.optional(),
  }),
  custom_css: z.string().optional(),
});

export type WidgetLabTheme = z.infer<typeof WidgetLabThemeSchema>;

export type ImportTargetMode = "light" | "dark" | "both";

/**
 * Mapowanie semantycznych kluczy WidgetLab → pola tokens_json branding_themes (light variant).
 * Klucze prefiksowane `dark_` są stosowane analogicznie.
 */
const COLOR_KEY_MAP: Record<string, string> = {
  primary: "primary_color",
  secondary: "secondary_color",
  background: "background_color",
  foreground: "foreground_color",
  muted: "muted_color",
  border: "border_color",
  destructive: "destructive_color",
  // shadcn extras
  accent: "sidebar_hover_color",
  "accent-foreground": "sidebar_foreground_hover_color",
  "muted-foreground": "sidebar_muted_foreground_color",
  // sidebar (v1.1) — pełne mapowanie do natywnych pól
  "sidebar-background": "sidebar_color",
  "sidebar-foreground": "sidebar_foreground_color",
  "sidebar-primary": "sidebar_active_color",
  "sidebar-primary-foreground": "sidebar_foreground_active_color",
  "sidebar-accent": "sidebar_hover_color",
  "sidebar-accent-foreground": "sidebar_foreground_hover_color",
  // chart palette
  "chart-1": "chart_1_color",
  "chart-2": "chart_2_color",
  "chart-3": "chart_3_color",
  "chart-4": "chart_4_color",
  "chart-5": "chart_5_color",
};

/**
 * Kolory zapisywane w overrides_json.global jako custom tokens (brak natywnych pól w DB).
 * Mapowanie: klucz źródłowy → nazwa property w globals.
 */
const STATUS_COLOR_KEYS: Record<string, string> = {
  success: "successColor",
  "success-foreground": "successForegroundColor",
  warning: "warningColor",
  "warning-foreground": "warningForegroundColor",
  info: "infoColor",
  "info-foreground": "infoForegroundColor",
  overlay: "overlayColor",
};

/**
 * Klucze świadomie pomijane z opisem — trafiają do ignored_fields.
 */
export const UNMAPPED_COLOR_KEY_DESCRIPTIONS: Record<string, string> = {
  card: "Brak osobnego pola karty w Core Admin Panel",
  "card-foreground": "Brak osobnego pola karty w Core Admin Panel",
  popover: "Brak osobnego pola popover w Core Admin Panel",
  "popover-foreground": "Brak osobnego pola popover w Core Admin Panel",
  ring: "Brak osobnego pola ring focus w Core Admin Panel",
  "primary-foreground": "Foreground primary jest wyliczany dynamicznie",
  "secondary-foreground": "Foreground secondary jest wyliczany dynamicznie",
  "destructive-foreground": "Foreground destructive jest wyliczany dynamicznie",
  input: "Brak osobnego pola input w Core Admin Panel (używamy border_color)",
  "sidebar-border": "Brak osobnego pola border sidebar (używamy border_color)",
  "sidebar-ring": "Brak osobnego pola ring focus sidebar",
};

const KNOWN_TOKEN_GROUPS = new Set([
  "colors",
  "dark",
  "typography",
  "spacing",
  "radius",
  "borders",
  "shadows",
  "zIndex",
  "motion",
  "componentOverrides",
]);

const IGNORED_TOP_LEVEL_OPTIONAL = new Set(["custom_css", "source_type"]);

// Whitelist nadpisań komponentów (rozszerzona w v1.1)
const ALLOWED_COMPONENTS = new Set([
  "button",
  "card",
  "input",
  "dialog",
  "tooltip",
  "badge",
  "select",
  "popover",
  "dropdown",
]);

// Aliasy v1.1 → kanoniczne nazwy property
const PROP_ALIASES: Record<string, string> = {
  radius: "borderRadius",
  shadow: "boxShadow",
};

const ALLOWED_PROPS = new Set([
  "borderRadius",
  "boxShadow",
  "padding",
  "paddingX",
  "paddingY",
  "fontSize",
  "fontWeight",
  "borderColor",
]);

export interface NormalizedTypography {
  fontFamily?: { sans?: string; mono?: string; serif?: string; heading?: string };
  fontSize?: Record<string, string>;
  fontWeight?: Record<string, string>;
  lineHeight?: Record<string, string>;
  letterSpacing?: Record<string, string>;
}

export interface SourceMeta {
  schema_version: string;
  original_slug: string;
  original_name: string;
  theme_type: string;
  target_mode: ImportTargetMode | "paired-auto";
  imported_at: string;
}

export interface MapResult {
  /** Nazwa motywu (z opcjonalnym suffixem przy kolizji — dorzucany w API) */
  name: string;
  description: string;
  tokens_json: Record<string, string>;
  border_radius: string | null;
  box_shadow: string | null;
  typography_json: NormalizedTypography;
  spacing_json: Record<string, string>;
  overrides_json: Record<string, Record<string, string>>;
  source_meta: SourceMeta;
  /** Lista pól z WidgetLab świadomie pominiętych z opisem */
  ignored_fields: string[];
  /** Czy motyw zawiera dodatkowe dane (typografia/spacing/overrides) */
  has_extended_data: boolean;
  /** Czy zastosowano automatyczny tryb paired (light + dark z tokens.dark) */
  is_paired_auto: boolean;
}

function applyColorSet(
  target: Record<string, string>,
  globals: Record<string, string>,
  colors: Record<string, string>,
  prefix: "" | "dark_",
): string[] {
  const skipped: string[] = [];
  for (const [key, value] of Object.entries(colors)) {
    // Status colors → globals (tylko wariant light, dark byłby nadpisany)
    if (STATUS_COLOR_KEYS[key]) {
      if (prefix === "") {
        globals[STATUS_COLOR_KEYS[key]] = value;
      } else {
        globals[`dark${STATUS_COLOR_KEYS[key].charAt(0).toUpperCase()}${STATUS_COLOR_KEYS[key].slice(1)}`] = value;
      }
      continue;
    }
    const mapped = COLOR_KEY_MAP[key];
    if (!mapped) {
      const desc = UNMAPPED_COLOR_KEY_DESCRIPTIONS[key];
      skipped.push(desc ? `tokens.colors.${key} — ${desc}` : `tokens.colors.${key}`);
      continue;
    }
    const finalKey = prefix === "dark_" ? `dark_${mapped.replace(/^dark_/, "")}` : mapped;
    target[finalKey] = value;
  }
  return skipped;
}

/**
 * Normalizuje typografię z formatu zagnieżdżonego ORAZ płaskiego do wspólnego kształtu.
 * Płaskie wartości stringów (fontSize:"16px", fontWeight:"400", lineHeight:"1.5", letterSpacing:"0")
 * trafiają do klucza `base`.
 */
function mapTypography(typo: Record<string, unknown> | undefined): NormalizedTypography {
  if (!typo || typeof typo !== "object") return {};
  const result: NormalizedTypography = {};

  const ff: NonNullable<NormalizedTypography["fontFamily"]> = {};
  const ffNested = typo.fontFamily;
  if (ffNested && typeof ffNested === "object" && !Array.isArray(ffNested)) {
    const o = ffNested as Record<string, unknown>;
    if (typeof o.sans === "string") ff.sans = o.sans.slice(0, 200);
    if (typeof o.mono === "string") ff.mono = o.mono.slice(0, 200);
    if (typeof o.serif === "string") ff.serif = o.serif.slice(0, 200);
    if (typeof o.heading === "string") ff.heading = o.heading.slice(0, 200);
  } else if (typeof ffNested === "string") {
    ff.sans = ffNested.slice(0, 200);
  }
  if (typeof typo.fontFamilyMono === "string") ff.mono = typo.fontFamilyMono.slice(0, 200);
  if (typeof typo.fontFamilySerif === "string") ff.serif = typo.fontFamilySerif.slice(0, 200);
  if (typeof typo.fontFamilyHeading === "string") ff.heading = typo.fontFamilyHeading.slice(0, 200);
  if (Object.keys(ff).length > 0) result.fontFamily = ff;

  const copyRecord = (source: unknown): Record<string, string> | undefined => {
    if (source === undefined || source === null) return undefined;
    // Płaska wartość: string lub liczba → { base: value }
    if (typeof source === "string" && source.length <= 50) {
      return { base: source };
    }
    if (typeof source === "number") {
      return { base: String(source) };
    }
    if (typeof source !== "object" || Array.isArray(source)) return undefined;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(source as Record<string, unknown>)) {
      if (typeof v === "string" && v.length <= 50) out[k] = v;
      else if (typeof v === "number") out[k] = String(v);
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };

  const fs = copyRecord(typo.fontSize);
  if (fs) result.fontSize = fs;
  const fw = copyRecord(typo.fontWeight);
  if (fw) result.fontWeight = fw;
  const lh = copyRecord(typo.lineHeight);
  if (lh) result.lineHeight = lh;
  const ls = copyRecord(typo.letterSpacing);
  if (ls) result.letterSpacing = ls;

  return result;
}

function mapSpacing(spacing: Record<string, string> | undefined): Record<string, string> {
  if (!spacing) return {};
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(spacing)) {
    if (count >= 50) break;
    if (typeof v === "string" && v.length <= 50 && k.length <= 40) {
      out[k] = v;
      count++;
    }
  }
  return out;
}

function mapOverrides(
  overrides: Record<string, Record<string, string>> | undefined,
): { overrides: Record<string, Record<string, string>>; skipped: string[] } {
  const out: Record<string, Record<string, string>> = {};
  const skipped: string[] = [];
  if (!overrides) return { overrides: out, skipped };

  for (const [component, props] of Object.entries(overrides)) {
    if (!ALLOWED_COMPONENTS.has(component)) {
      skipped.push(`tokens.componentOverrides.${component} — komponent spoza obsługiwanej listy`);
      continue;
    }
    if (!props || typeof props !== "object") continue;
    const filtered: Record<string, string> = {};
    for (const [propRaw, value] of Object.entries(props)) {
      const prop = PROP_ALIASES[propRaw] ?? propRaw;
      if (!ALLOWED_PROPS.has(prop)) {
        skipped.push(
          `tokens.componentOverrides.${component}.${propRaw} — właściwość spoza obsługiwanej listy`,
        );
        continue;
      }
      if (typeof value === "string" && value.length <= 500) {
        filtered[prop] = value;
      }
    }
    if (Object.keys(filtered).length > 0) {
      out[component] = filtered;
    }
  }
  return { overrides: out, skipped };
}

/**
 * Mapuje sparsowany motyw WidgetLab na payload do `branding_themes`.
 *
 * Strategia mapowania:
 *  - `theme_type === "paired"` AND `tokens.dark.colors` → AUTOMATYCZNIE wypełnia
 *    light z `tokens.colors` i dark z `tokens.dark.colors` (target ignorowany)
 *  - `light`  → wypełnia tylko pola light
 *  - `dark`   → wypełnia tylko pola dark
 *  - `both`   → wypełnia oba zestawy tymi samymi kolorami
 */
export function mapWidgetLabToBrandingTheme(
  theme: WidgetLabTheme,
  target: ImportTargetMode,
): MapResult {
  const tokens_json: Record<string, string> = {};
  const globalOverrides: Record<string, string> = {};
  const skipped: string[] = [];

  const isPairedAuto = theme.theme_type === "paired" && !!theme.tokens.dark?.colors;

  if (isPairedAuto) {
    skipped.push(...applyColorSet(tokens_json, globalOverrides, theme.tokens.colors, ""));
    skipped.push(...applyColorSet(tokens_json, globalOverrides, theme.tokens.dark!.colors, "dark_"));
  } else {
    if (target === "light" || target === "both") {
      skipped.push(...applyColorSet(tokens_json, globalOverrides, theme.tokens.colors, ""));
    }
    if (target === "dark" || target === "both") {
      skipped.push(...applyColorSet(tokens_json, globalOverrides, theme.tokens.colors, "dark_"));
    }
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

  // Borders (semantyczne, opcjonalne)
  const borders = theme.tokens.borders;
  if (borders?.color) {
    if (!tokens_json.border_color) tokens_json.border_color = borders.color;
    if (!tokens_json.dark_border_color && (target === "dark" || target === "both" || isPairedAuto)) {
      tokens_json.dark_border_color = borders.color;
    }
  }
  if (borders?.width) globalOverrides.borderWidth = borders.width;
  if (borders?.borderWidthDefault) globalOverrides.borderWidthDefault = borders.borderWidthDefault;
  if (borders?.borderWidthStrong) globalOverrides.borderWidthStrong = borders.borderWidthStrong;
  if (borders?.borderStyleDefault) globalOverrides.borderStyleDefault = borders.borderStyleDefault;

  // zIndex → overrides_json.global (z prefixem)
  if (theme.tokens.zIndex) {
    for (const [k, v] of Object.entries(theme.tokens.zIndex)) {
      if (typeof v === "string") globalOverrides[`zIndex.${k}`] = v;
    }
  }

  // motion → overrides_json.global (z prefixem)
  if (theme.tokens.motion) {
    if (theme.tokens.motion.durations) {
      for (const [k, v] of Object.entries(theme.tokens.motion.durations)) {
        if (typeof v === "string") globalOverrides[`motion.duration.${k}`] = v;
      }
    }
    if (theme.tokens.motion.easings) {
      for (const [k, v] of Object.entries(theme.tokens.motion.easings)) {
        if (typeof v === "string") globalOverrides[`motion.easing.${k}`] = v;
      }
    }
  }

  // Typography / Spacing / Overrides
  const typography_json = mapTypography(theme.tokens.typography as Record<string, unknown> | undefined);
  const spacing_json = mapSpacing(theme.tokens.spacing);
  const { overrides: overrides_json, skipped: overrideSkipped } = mapOverrides(
    theme.tokens.componentOverrides,
  );
  if (Object.keys(globalOverrides).length > 0) {
    overrides_json.global = { ...(overrides_json.global ?? {}), ...globalOverrides };
  }

  // Ignorowane sekcje
  const ignored_fields = [...skipped, ...overrideSkipped];
  let has_extended_data =
    Object.keys(typography_json).length > 0 ||
    Object.keys(spacing_json).length > 0 ||
    Object.keys(overrides_json).length > 0;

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
    if (group === "componentOverrides" && theme.tokens.componentOverrides) {
      ignored_fields.push("tokens.componentOverrides");
      has_extended_data = true;
    }
  }

  for (const k of IGNORED_TOP_LEVEL_OPTIONAL) {
    const value = (theme as unknown as Record<string, unknown>)[k];
    if (value) {
      if (k === "custom_css") {
        ignored_fields.push("custom_css — Custom CSS nie jest importowany w tej wersji");
      } else {
        ignored_fields.push(k);
      }
    }
  }

  const source_meta: SourceMeta = {
    schema_version: theme.schema_version,
    original_slug: theme.slug,
    original_name: theme.name,
    theme_type: theme.theme_type,
    target_mode: isPairedAuto ? "paired-auto" : target,
    imported_at: new Date().toISOString(),
  };

  return {
    name: theme.name.trim(),
    description: (theme.description ?? "").trim(),
    tokens_json,
    border_radius,
    box_shadow,
    typography_json,
    spacing_json,
    overrides_json,
    source_meta,
    ignored_fields: [...new Set(ignored_fields)].sort(),
    has_extended_data,
    is_paired_auto: isPairedAuto,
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

/**
 * Domyślny tryb importu na bazie theme_type WidgetLab.
 * Dla `paired` z osobną paletą dark zwraca `both` (mapper i tak ignoruje target).
 */
export function defaultTargetMode(theme: WidgetLabTheme): ImportTargetMode {
  if (theme.theme_type === "light") return "light";
  if (theme.theme_type === "dark") return "dark";
  return "both";
}

/** Czy motyw zawiera pełną parę palet (light + dark) i nie wymaga wyboru target. */
export function isPairedTheme(theme: WidgetLabTheme): boolean {
  return theme.theme_type === "paired" && !!theme.tokens.dark?.colors;
}
