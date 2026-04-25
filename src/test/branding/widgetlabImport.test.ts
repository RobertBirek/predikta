import { describe, expect, it, vi } from "vitest";

import {
  WidgetLabThemeSchema,
  parseWidgetLabJson,
  mapWidgetLabToBrandingTheme,
  defaultTargetMode,
  isPairedTheme,
} from "@/lib/widgetlabThemeMapper";

const baseColors = {
  primary: "#3B82F6",
  secondary: "#64748B",
  background: "#FFFFFF",
  foreground: "#0F172A",
  muted: "#F1F5F9",
  "muted-foreground": "#64748B",
  accent: "#E2E8F0",
  "accent-foreground": "#0F172A",
  destructive: "#EF4444",
  border: "#E2E8F0",
};

const validTheme = {
  schema_version: "1.1",
  name: "Calm Data Lab",
  slug: "calm-data-lab",
  description: "Spokojny motyw dla aplikacji analitycznych",
  theme_type: "light",
  source_type: "widgetlab",
  tokens: {
    colors: {
      ...baseColors,
      // nieobsługiwane semantycznie — trafią do ignored z opisem
      card: "#FFFFFF",
      ring: "#3B82F6",
    },
    typography: {
      fontFamily: { sans: "Inter" },
      fontSize: { base: "14px" },
    },
    spacing: { md: "1rem" },
    radius: { sm: "0.25rem", md: "0.5rem", lg: "0.75rem" },
    shadows: { md: "0 4px 6px -1px rgb(0 0 0 / 0.1)" },
    componentOverrides: { button: { borderRadius: "0.5rem" } },
  },
  custom_css: ".x{color:red}",
};

const pairedTheme = {
  schema_version: "1.1",
  name: "Calm Data Lab Paired",
  slug: "calm-data-lab-paired",
  description: "Para light + dark",
  theme_type: "paired",
  tokens: {
    colors: { ...baseColors },
    dark: {
      colors: {
        ...baseColors,
        primary: "#60A5FA",
        background: "#0F172A",
      },
    },
    radius: { md: "0.5rem" },
    shadows: { md: "0 1px 2px rgba(0,0,0,.1)" },
  },
};

describe("WidgetLabThemeSchema", () => {
  it("akceptuje poprawny motyw", () => {
    const result = WidgetLabThemeSchema.safeParse(validTheme);
    expect(result.success).toBe(true);
  });

  it("akceptuje theme_type 'paired'", () => {
    const result = WidgetLabThemeSchema.safeParse(pairedTheme);
    expect(result.success).toBe(true);
  });

  it("odrzuca brak schema_version", () => {
    const { schema_version, ...rest } = validTheme;
    void schema_version;
    const result = WidgetLabThemeSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it("odrzuca błędny kolor HEX", () => {
    const broken = {
      ...validTheme,
      tokens: { ...validTheme.tokens, colors: { ...validTheme.tokens.colors, primary: "blue" } },
    };
    const result = WidgetLabThemeSchema.safeParse(broken);
    expect(result.success).toBe(false);
  });

  it("odrzuca brak wymaganego primary", () => {
    const colors = { ...validTheme.tokens.colors };
    delete (colors as Record<string, string>).primary;
    const broken = { ...validTheme, tokens: { ...validTheme.tokens, colors } };
    const result = WidgetLabThemeSchema.safeParse(broken);
    expect(result.success).toBe(false);
  });
});

describe("parseWidgetLabJson", () => {
  it("zwraca błąd dla nieprawidłowego JSON", () => {
    const result = parseWidgetLabJson("{ broken");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/JSON/i);
  });

  it("parsuje poprawny JSON i zwraca sparsowany motyw", () => {
    const result = parseWidgetLabJson(JSON.stringify(validTheme));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.theme.name).toBe("Calm Data Lab");
  });
});

describe("mapWidgetLabToBrandingTheme — tryb light", () => {
  it("wypełnia tylko pola light, dark są puste", () => {
    const parsed = WidgetLabThemeSchema.parse(validTheme);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.tokens_json.primary_color).toBe("#3B82F6");
    expect(result.tokens_json.background_color).toBe("#FFFFFF");
    expect(result.tokens_json.dark_primary_color).toBeUndefined();
    expect(result.border_radius).toBe("0.5rem");
    expect(result.box_shadow).toContain("rgb(0 0 0");
    expect(result.is_paired_auto).toBe(false);
  });
});

describe("mapWidgetLabToBrandingTheme — tryb dark", () => {
  it("wypełnia tylko pola dark", () => {
    const parsed = WidgetLabThemeSchema.parse({ ...validTheme, theme_type: "dark" });
    const result = mapWidgetLabToBrandingTheme(parsed, "dark");
    expect(result.tokens_json.dark_primary_color).toBe("#3B82F6");
    expect(result.tokens_json.dark_background_color).toBe("#FFFFFF");
    expect(result.tokens_json.primary_color).toBeUndefined();
  });
});

describe("mapWidgetLabToBrandingTheme — tryb both", () => {
  it("wypełnia oba zestawy tymi samymi kolorami", () => {
    const parsed = WidgetLabThemeSchema.parse({ ...validTheme, theme_type: "custom" });
    const result = mapWidgetLabToBrandingTheme(parsed, "both");
    expect(result.tokens_json.primary_color).toBe("#3B82F6");
    expect(result.tokens_json.dark_primary_color).toBe("#3B82F6");
  });
});

describe("mapWidgetLabToBrandingTheme — paired auto", () => {
  it("paired + tokens.dark.colors → light z colors, dark z dark.colors, is_paired_auto=true", () => {
    const parsed = WidgetLabThemeSchema.parse(pairedTheme);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.is_paired_auto).toBe(true);
    expect(result.tokens_json.primary_color).toBe("#3B82F6");
    expect(result.tokens_json.dark_primary_color).toBe("#60A5FA");
    expect(result.tokens_json.background_color).toBe("#FFFFFF");
    expect(result.tokens_json.dark_background_color).toBe("#0F172A");
    expect(result.source_meta.target_mode).toBe("paired-auto");
  });

  it("paired bez tokens.dark → fallback do trybu wybranego przez użytkownika", () => {
    const noDark = { ...pairedTheme, tokens: { ...pairedTheme.tokens, dark: undefined } };
    const parsed = WidgetLabThemeSchema.parse(noDark);
    const result = mapWidgetLabToBrandingTheme(parsed, "dark");
    expect(result.is_paired_auto).toBe(false);
    expect(result.tokens_json.dark_primary_color).toBe("#3B82F6");
    expect(result.tokens_json.primary_color).toBeUndefined();
  });

  it("isPairedTheme rozpoznaje pełną parę palet", () => {
    expect(isPairedTheme(WidgetLabThemeSchema.parse(pairedTheme))).toBe(true);
    expect(isPairedTheme(WidgetLabThemeSchema.parse(validTheme))).toBe(false);
  });
});

describe("Typography mapping", () => {
  it("kopiuje typografię z formatu zagnieżdżonego", () => {
    const parsed = WidgetLabThemeSchema.parse(validTheme);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.typography_json.fontFamily?.sans).toBe("Inter");
    expect(result.typography_json.fontSize?.base).toBe("14px");
  });

  it("normalizuje płaski format typography (fontFamily jako string + fontFamilyMono)", () => {
    const flat = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        typography: {
          fontFamily: "Inter",
          fontFamilyMono: "JetBrains Mono",
          fontWeight: { normal: "400", bold: "700" },
          lineHeight: { base: "1.5" },
        },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(flat);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.typography_json.fontFamily?.sans).toBe("Inter");
    expect(result.typography_json.fontFamily?.mono).toBe("JetBrains Mono");
    expect(result.typography_json.fontWeight?.normal).toBe("400");
    expect(result.typography_json.fontWeight?.bold).toBe("700");
    expect(result.typography_json.lineHeight?.base).toBe("1.5");
  });
});

describe("Spacing mapping", () => {
  it("kopiuje spacing 1:1", () => {
    const withSpacing = {
      ...validTheme,
      tokens: { ...validTheme.tokens, spacing: { sm: "0.5rem", md: "1rem", lg: "1.5rem" } },
    };
    const parsed = WidgetLabThemeSchema.parse(withSpacing);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.spacing_json).toEqual({ sm: "0.5rem", md: "1rem", lg: "1.5rem" });
  });
});

describe("Component overrides — whitelist", () => {
  it("filtruje komponenty spoza whitelist (np. navbar)", () => {
    const withOverrides = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        componentOverrides: {
          button: { borderRadius: "0.5rem", boxShadow: "none" },
          navbar: { borderRadius: "0" },
        },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(withOverrides);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.overrides_json.button).toEqual({
      borderRadius: "0.5rem",
      boxShadow: "none",
    });
    expect(result.overrides_json.navbar).toBeUndefined();
    expect(result.ignored_fields.some((f) => f.includes("componentOverrides.navbar"))).toBe(true);
  });

  it("filtruje properties spoza whitelist (np. button.color)", () => {
    const withOverrides = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        componentOverrides: {
          button: { borderRadius: "0.5rem", color: "#FF0000" },
        },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(withOverrides);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.overrides_json.button).toEqual({ borderRadius: "0.5rem" });
    expect(
      result.ignored_fields.some((f) => f.includes("componentOverrides.button.color")),
    ).toBe(true);
  });
});

describe("source_meta", () => {
  it("zawiera schema_version, slug, name, theme_type, target_mode, imported_at", () => {
    const parsed = WidgetLabThemeSchema.parse(validTheme);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.source_meta.schema_version).toBe("1.0");
    expect(result.source_meta.original_slug).toBe("calm-data-lab");
    expect(result.source_meta.original_name).toBe("Calm Data Lab");
    expect(result.source_meta.theme_type).toBe("light");
    expect(result.source_meta.target_mode).toBe("light");
    expect(typeof result.source_meta.imported_at).toBe("string");
    expect(() => new Date(result.source_meta.imported_at).toISOString()).not.toThrow();
  });
});

describe("ignored_fields — opisy i custom_css", () => {
  it("custom_css zawsze w ignored_fields z opisem", () => {
    const parsed = WidgetLabThemeSchema.parse(validTheme);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.ignored_fields.some((f) => f.startsWith("custom_css"))).toBe(true);
    expect(result.ignored_fields.some((f) => f.includes("nie jest importowany"))).toBe(true);
  });

  it("klucze card/ring → ignored z opisem", () => {
    const parsed = WidgetLabThemeSchema.parse(validTheme);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.ignored_fields.some((f) => f.includes("tokens.colors.card"))).toBe(true);
    expect(result.ignored_fields.some((f) => f.includes("tokens.colors.ring"))).toBe(true);
    expect(result.ignored_fields.some((f) => f.includes("Brak osobnego pola"))).toBe(true);
  });

  it("raportuje pominięte sekcje typography/spacing/components", () => {
    const parsed = WidgetLabThemeSchema.parse(validTheme);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.ignored_fields).toEqual(
      expect.arrayContaining([
        "tokens.typography",
        "tokens.spacing",
        "tokens.componentOverrides",
      ]),
    );
    expect(result.has_extended_data).toBe(true);
  });
});

describe("Borders fallback", () => {
  it("tokens.borders.color jako fallback border_color gdy brak w tokens.colors", () => {
    const colors = { ...baseColors };
    delete (colors as Record<string, string>).border;
    const withBorders = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        colors: { ...colors, primary: "#3B82F6", background: "#FFFFFF" },
        borders: { color: "#ABCDEF", width: "2px" },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(withBorders);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.tokens_json.border_color).toBe("#ABCDEF");
  });

  it("tokens.borders.width zapisywane w overrides_json.global.borderWidth", () => {
    const withBorders = {
      ...validTheme,
      tokens: { ...validTheme.tokens, borders: { width: "3px" } },
    };
    const parsed = WidgetLabThemeSchema.parse(withBorders);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.overrides_json.global?.borderWidth).toBe("3px");
  });
});

describe("defaultTargetMode", () => {
  it("light → light", () => {
    expect(defaultTargetMode(WidgetLabThemeSchema.parse(validTheme))).toBe("light");
  });
  it("dark → dark", () => {
    expect(defaultTargetMode(WidgetLabThemeSchema.parse({ ...validTheme, theme_type: "dark" }))).toBe(
      "dark",
    );
  });
  it("custom → both", () => {
    expect(defaultTargetMode(WidgetLabThemeSchema.parse({ ...validTheme, theme_type: "custom" }))).toBe(
      "both",
    );
  });
  it("paired → both", () => {
    expect(defaultTargetMode(WidgetLabThemeSchema.parse(pairedTheme))).toBe("both");
  });
});

describe("API integration — insert payload zawiera nowe pola", () => {
  it("importWidgetLabTheme wysyła typography/spacing/overrides/source/source_meta", async () => {
    const captured: Record<string, unknown>[] = [];

    vi.resetModules();
    vi.doMock("@/integrations/supabase/client", () => ({
      supabase: {
        from: () => ({
          select: () => ({ ilike: () => Promise.resolve({ data: [] }) }),
          insert: (payload: Record<string, unknown>) => {
            captured.push(payload);
            return {
              select: () => ({
                single: () =>
                  Promise.resolve({
                    data: { id: "00000000-0000-0000-0000-000000000001", name: payload.name },
                    error: null,
                  }),
              }),
            };
          },
        }),
        rpc: () => Promise.resolve({ error: null }),
      },
    }));

    const { importWidgetLabTheme } = await import("@/lib/widgetlabThemeApi");
    const parsed = WidgetLabThemeSchema.parse(pairedTheme);
    const result = await importWidgetLabTheme(parsed, "both");

    expect(result.is_paired_auto).toBe(true);
    expect(captured).toHaveLength(1);
    const payload = captured[0];
    expect(payload.source).toBe("widgetlab");
    expect(payload).toHaveProperty("typography_json");
    expect(payload).toHaveProperty("spacing_json");
    expect(payload).toHaveProperty("overrides_json");
    expect(payload).toHaveProperty("source_meta");
    expect((payload.source_meta as Record<string, unknown>).original_slug).toBe(
      "calm-data-lab-paired",
    );
  });
});
