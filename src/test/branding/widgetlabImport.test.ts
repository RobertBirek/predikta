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
    expect(result.source_meta.schema_version).toBe("1.1");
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
    const mockRpc = vi.fn().mockResolvedValue({ error: null });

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
        rpc: (...args: unknown[]) => mockRpc(...args),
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
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe("v1.1 — sidebar colors mapowane do natywnych pól", () => {
  it("sidebar-background/foreground/primary/accent → sidebar_*_color", () => {
    const withSidebar = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        colors: {
          ...validTheme.tokens.colors,
          "sidebar-background": "#0F172A",
          "sidebar-foreground": "#CBD5E1",
          "sidebar-primary": "#818CF8",
          "sidebar-primary-foreground": "#FFFFFF",
          "sidebar-accent": "#1E293B",
          "sidebar-accent-foreground": "#F8FAFC",
        },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(withSidebar);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.tokens_json.sidebar_color).toBe("#0F172A");
    expect(result.tokens_json.sidebar_foreground_color).toBe("#CBD5E1");
    expect(result.tokens_json.sidebar_active_color).toBe("#818CF8");
    expect(result.tokens_json.sidebar_foreground_active_color).toBe("#FFFFFF");
    expect(result.tokens_json.sidebar_hover_color).toBe("#1E293B");
    expect(result.tokens_json.sidebar_foreground_hover_color).toBe("#F8FAFC");
  });
});

describe("v1.1 — status colors → overrides_json.global", () => {
  it("success/warning/info/overlay zapisywane jako custom tokens w globals", () => {
    const withStatus = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        colors: {
          ...validTheme.tokens.colors,
          success: "#22C55E",
          "success-foreground": "#FFFFFF",
          warning: "#F59E0B",
          info: "#3B82F6",
          overlay: "#0F172A80",
        },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(withStatus);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.overrides_json.global?.successColor).toBe("#22C55E");
    expect(result.overrides_json.global?.successForegroundColor).toBe("#FFFFFF");
    expect(result.overrides_json.global?.warningColor).toBe("#F59E0B");
    expect(result.overrides_json.global?.infoColor).toBe("#3B82F6");
    expect(result.overrides_json.global?.overlayColor).toBe("#0F172A80");
  });
});

describe("v1.1 — borders rozszerzone", () => {
  it("borderWidthDefault/Strong/Style → overrides_json.global", () => {
    const withBorders = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        borders: {
          borderWidthDefault: "1px",
          borderWidthStrong: "2px",
          borderStyleDefault: "solid",
        },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(withBorders);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.overrides_json.global?.borderWidthDefault).toBe("1px");
    expect(result.overrides_json.global?.borderWidthStrong).toBe("2px");
    expect(result.overrides_json.global?.borderStyleDefault).toBe("solid");
  });
});

describe("v1.1 — zIndex i motion → overrides_json.global", () => {
  it("zIndex.* zapisywane z prefixem 'zIndex.'", () => {
    const withZ = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        zIndex: { dropdown: "1000", modal: "1040", toast: "1060" },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(withZ);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.overrides_json.global?.["zIndex.dropdown"]).toBe("1000");
    expect(result.overrides_json.global?.["zIndex.modal"]).toBe("1040");
    expect(result.overrides_json.global?.["zIndex.toast"]).toBe("1060");
  });

  it("motion.durations/easings → 'motion.duration.*' / 'motion.easing.*'", () => {
    const withMotion = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        motion: {
          durations: { fast: "150ms", base: "250ms" },
          easings: { standard: "cubic-bezier(0.4, 0, 0.2, 1)" },
        },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(withMotion);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.overrides_json.global?.["motion.duration.fast"]).toBe("150ms");
    expect(result.overrides_json.global?.["motion.duration.base"]).toBe("250ms");
    expect(result.overrides_json.global?.["motion.easing.standard"]).toBe("cubic-bezier(0.4, 0, 0.2, 1)");
  });
});

describe("v1.1 — aliasy properties w componentOverrides", () => {
  it("radius → borderRadius, shadow → boxShadow", () => {
    const withAliases = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        componentOverrides: {
          button: { radius: "8px", paddingX: "16px", paddingY: "8px", fontWeight: "500" },
          card: { radius: "12px", shadow: "0 4px 6px rgba(0,0,0,0.1)", padding: "24px" },
          input: { radius: "6px", borderColor: "#e2e8f0" },
        },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(withAliases);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.overrides_json.button).toEqual({
      borderRadius: "8px",
      paddingX: "16px",
      paddingY: "8px",
      fontWeight: "500",
    });
    expect(result.overrides_json.card).toEqual({
      borderRadius: "12px",
      boxShadow: "0 4px 6px rgba(0,0,0,0.1)",
      padding: "24px",
    });
    expect(result.overrides_json.input).toEqual({
      borderRadius: "6px",
      borderColor: "#e2e8f0",
    });
  });
});

describe("v1.1 — typografia płaska z fontFamilyHeading + fontSize jako string", () => {
  it("fontFamilyHeading → fontFamily.heading; fontSize:'16px' → fontSize.base", () => {
    const flat = {
      ...validTheme,
      tokens: {
        ...validTheme.tokens,
        typography: {
          fontFamily: "Inter, system-ui, sans-serif",
          fontFamilyHeading: "Space Grotesk, system-ui, sans-serif",
          fontFamilyMono: "'JetBrains Mono', monospace",
          fontSize: "16px",
          fontWeight: "400",
          lineHeight: "1.5",
          letterSpacing: "0",
        },
      },
    };
    const parsed = WidgetLabThemeSchema.parse(flat);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.typography_json.fontFamily?.sans).toContain("Inter");
    expect(result.typography_json.fontFamily?.heading).toContain("Space Grotesk");
    expect(result.typography_json.fontFamily?.mono).toContain("JetBrains Mono");
    expect(result.typography_json.fontSize?.base).toBe("16px");
    expect(result.typography_json.fontWeight?.base).toBe("400");
    expect(result.typography_json.lineHeight?.base).toBe("1.5");
    expect(result.typography_json.letterSpacing?.base).toBe("0");
  });
});
