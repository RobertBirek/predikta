/**
 * Aplikowanie typografii aktywnego motywu (branding_themes.typography_json).
 *
 * Motywy pochodzą z importu WidgetLab (schema 1.1) lub seeda systemowego.
 * Wartości trafiają do zmiennych CSS (--font-sans / --font-display / --font-mono),
 * które konsumuje tailwind.config.ts. Każda rodzina jest sanityzowana,
 * bo payload pochodzi z DB (import zewnętrznego narzędzia) — odrzucamy
 * wszystko poza literami, cyframi, spacją i separatorami stosu fontów,
 * aby wykluczyć iniekcję CSS.
 */

export type ThemeFontFamily = {
  sans?: string;
  mono?: string;
  serif?: string;
  heading?: string;
};

export type ThemeTypography = {
  fontFamily?: ThemeFontFamily;
  fontSize?: Record<string, string>;
  fontWeight?: Record<string, string>;
  lineHeight?: Record<string, string>;
  letterSpacing?: Record<string, string>;
};

const FAMILY_PATTERN = /^[\p{L}\p{N} ,'-]+$/u;

function sanitizeSingleFamily(raw: string): string | null {
  const bare = raw.trim().replace(/^['"]+|['"]+$/g, "");
  if (!bare || bare.length > 100 || !FAMILY_PATTERN.test(bare)) return null;
  return `"${bare}"`;
}

/** Sanityzuje stos fontów ("Inter, sans serif" → `"Inter", "sans serif"`); null gdy niebezpieczne. */
export function sanitizeFontFamily(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || value.length > 200) return null;
  const parts = value.split(",");
  const cleaned: string[] = [];
  for (const part of parts) {
    const single = sanitizeSingleFamily(part);
    if (!single) return null;
    cleaned.push(single);
  }
  return cleaned.length > 0 ? cleaned.join(", ") : null;
}

export function applyThemeTypography(typography: unknown): void {
  if (!typography || typeof typography !== "object" || Array.isArray(typography)) return;
  const typo = typography as Partial<ThemeTypography>;
  const families = typo.fontFamily;
  if (!families || typeof families !== "object") return;

  const root = document.documentElement;
  const sans = sanitizeFontFamily(families.sans);
  const heading = sanitizeFontFamily(families.heading);
  const mono = sanitizeFontFamily(families.mono);

  if (sans) root.style.setProperty("--font-sans", sans);
  if (heading) root.style.setProperty("--font-display", heading);
  if (mono) root.style.setProperty("--font-mono", mono);
}

export function clearThemeTypography(): void {
  const root = document.documentElement;
  root.style.removeProperty("--font-sans");
  root.style.removeProperty("--font-display");
  root.style.removeProperty("--font-mono");
}
