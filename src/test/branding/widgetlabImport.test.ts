import { describe, expect, it } from "vitest";

import {
  WidgetLabThemeSchema,
  parseWidgetLabJson,
  mapWidgetLabToBrandingTheme,
  defaultTargetMode,
} from "@/lib/widgetlabThemeMapper";

const validTheme = {
  schema_version: "1.0",
  name: "Calm Data Lab",
  slug: "calm-data-lab",
  description: "Spokojny motyw dla aplikacji analitycznych",
  theme_type: "light",
  source_type: "widgetlab",
  tokens: {
    colors: {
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
      // nieobsługiwane semantycznie w MVP — trafią do ignored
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

describe("WidgetLabThemeSchema", () => {
  it("akceptuje poprawny motyw", () => {
    const result = WidgetLabThemeSchema.safeParse(validTheme);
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

describe("ignored_fields", () => {
  it("raportuje pominięte sekcje typography/spacing/components/custom_css", () => {
    const parsed = WidgetLabThemeSchema.parse(validTheme);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.ignored_fields).toEqual(
      expect.arrayContaining([
        "tokens.typography",
        "tokens.spacing",
        "tokens.componentOverrides",
        "custom_css",
      ]),
    );
    expect(result.has_extended_data).toBe(true);
  });

  it("raportuje nieznane semantycznie kolory (np. card, ring)", () => {
    const parsed = WidgetLabThemeSchema.parse(validTheme);
    const result = mapWidgetLabToBrandingTheme(parsed, "light");
    expect(result.ignored_fields).toEqual(
      expect.arrayContaining(["tokens.colors.card", "tokens.colors.ring"]),
    );
  });
});

describe("defaultTargetMode", () => {
  it("light → light", () => {
    expect(defaultTargetMode(WidgetLabThemeSchema.parse(validTheme))).toBe("light");
  });
  it("dark → dark", () => {
    expect(defaultTargetMode(WidgetLabThemeSchema.parse({ ...validTheme, theme_type: "dark" }))).toBe("dark");
  });
  it("custom → both", () => {
    expect(defaultTargetMode(WidgetLabThemeSchema.parse({ ...validTheme, theme_type: "custom" }))).toBe("both");
  });
});
