import { FC, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { applyThemeTypography } from "@/lib/themeTypography";

export type BrandingData = {
  appName: string;
  appDescription: string;
  primaryColor: string | null;
  secondaryColor: string | null;
  backgroundColor: string | null;
  foregroundColor: string | null;
  borderColor: string | null;
  sidebarColor: string | null;
  darkPrimaryColor: string | null;
  darkSecondaryColor: string | null;
  darkBackgroundColor: string | null;
  darkForegroundColor: string | null;
  darkBorderColor: string | null;
  darkSidebarColor: string | null;
  logoSquareUrl: string | null;
  logoHorizontalUrl: string | null;
  logoDarkUrl: string | null;
  logoDarkSquareUrl: string | null;
  faviconUrl: string | null;
  manifestThemeColor: string | null;
  manifestBackgroundColor: string | null;
  defaultTheme: string;
};

type BrandingContextValue = BrandingData & { refetch: () => Promise<void> };

const defaultBranding: BrandingData = {
  appName: "Predikta",
  appDescription: "",
  primaryColor: null,
  secondaryColor: null,
  backgroundColor: null,
  foregroundColor: null,
  borderColor: null,
  sidebarColor: null,
  darkPrimaryColor: null,
  darkSecondaryColor: null,
  darkBackgroundColor: null,
  darkForegroundColor: null,
  darkBorderColor: null,
  darkSidebarColor: null,
  logoSquareUrl: null,
  logoHorizontalUrl: null,
  logoDarkUrl: null,
  logoDarkSquareUrl: null,
  faviconUrl: null,
  manifestThemeColor: null,
  manifestBackgroundColor: null,
  defaultTheme: "system",
};

const BrandingContext = createContext<BrandingContextValue>({ ...defaultBranding, refetch: async () => {} });

export const useBranding = () => useContext(BrandingContext);

export function hexToHSL(hex: string): string | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return null;

  let r = parseInt(result[1], 16) / 255;
  let g = parseInt(result[2], 16) / 255;
  let b = parseInt(result[3], 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }

  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export function applyColorVariable(name: string, hex: string | null) {
  if (!hex) return;
  const hsl = hexToHSL(hex);
  if (!hsl) return;
  document.documentElement.style.setProperty(name, hsl);
}

/** Luminancja względna WCAG (sRGB) dla koloru HEX. */
export function relativeLuminance(hex: string): number | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return null;
  const channel = (v: string) => {
    const c = parseInt(v, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(result[1]) + 0.7152 * channel(result[2]) + 0.0722 * channel(result[3]);
}

const FG_DARK = "222.2 47.4% 11.2%";
const FG_LIGHT = "210 40% 98%";
// Przybliżona luminancja kandydatów FG_DARK / FG_LIGHT (do porównania kontrastu).
const FG_DARK_LUMINANCE = 0.012;
const FG_LIGHT_LUMINANCE = 0.938;

/** Wybiera tekst (ciemny/jasny) o wyższym kontraście WCAG względem tła. */
export function generateForegroundColor(hex: string | null): string | null {
  if (!hex) return null;
  const luminance = relativeLuminance(hex);
  if (luminance == null) return null;
  const contrastWithLight = (FG_LIGHT_LUMINANCE + 0.05) / (luminance + 0.05);
  const contrastWithDark = (luminance + 0.05) / (FG_DARK_LUMINANCE + 0.05);
  return contrastWithDark >= contrastWithLight ? FG_DARK : FG_LIGHT;
}

function applyBrandingColors(data: Record<string, unknown>, isDark: boolean) {
  const c = (k: string): string | null => {
    const v = data[k];
    return typeof v === "string" && v ? v : null;
  };
  const p = isDark ? c("dark_primary_color") : c("primary_color");
  const s = isDark ? c("dark_secondary_color") : c("secondary_color");
  const bg = isDark ? c("dark_background_color") : c("background_color");
  const fg = isDark ? c("dark_foreground_color") : c("foreground_color");
  const border = isDark ? c("dark_border_color") : c("border_color");
  const sidebar = isDark ? c("dark_sidebar_color") : c("sidebar_color");
  const destructive = isDark ? c("dark_destructive_color") : c("destructive_color");
  const muted = isDark ? c("dark_muted_color") : c("muted_color");

  if (p) {
    applyColorVariable("--primary", p);
    const pfg = generateForegroundColor(p);
    if (pfg) document.documentElement.style.setProperty("--primary-foreground", pfg);
    applyColorVariable("--ring", p);
    applyColorVariable("--sidebar-primary", p);
  }
  if (s) {
    applyColorVariable("--secondary", s);
    const sfg = generateForegroundColor(s);
    if (sfg) document.documentElement.style.setProperty("--secondary-foreground", sfg);
    applyColorVariable("--accent", s);
    if (sfg) document.documentElement.style.setProperty("--accent-foreground", sfg);
  }
  if (bg) {
    applyColorVariable("--background", bg);
    applyColorVariable("--card", bg);
    applyColorVariable("--popover", bg);
  }
  if (fg) {
    applyColorVariable("--foreground", fg);
    applyColorVariable("--card-foreground", fg);
    applyColorVariable("--popover-foreground", fg);
  }
  if (border) {
    applyColorVariable("--border", border);
    applyColorVariable("--input", border);
  }
  if (sidebar) {
    applyColorVariable("--sidebar-background", sidebar);
  }
  if (destructive) {
    applyColorVariable("--destructive", destructive);
    const dfg = generateForegroundColor(destructive);
    if (dfg) document.documentElement.style.setProperty("--destructive-foreground", dfg);
  }
  if (muted) {
    applyColorVariable("--muted", muted);
  }

  const hover = isDark ? c("dark_sidebar_hover_color") : c("sidebar_hover_color");
  const active = isDark ? c("dark_sidebar_active_color") : c("sidebar_active_color");
  const sfg = isDark ? c("dark_sidebar_foreground_color") : c("sidebar_foreground_color");
  const sfgHover = isDark ? c("dark_sidebar_foreground_hover_color") : c("sidebar_foreground_hover_color");
  const sfgActive = isDark ? c("dark_sidebar_foreground_active_color") : c("sidebar_foreground_active_color");
  const smuted = isDark ? c("dark_sidebar_muted_foreground_color") : c("sidebar_muted_foreground_color");
  if (hover) {
    applyColorVariable("--sidebar-accent", hover);
  }
  if (active) {
    applyColorVariable("--sidebar-primary", active);
    const afg = generateForegroundColor(active);
    if (afg) document.documentElement.style.setProperty("--sidebar-primary-foreground", afg);
  }
  if (sfg) {
    applyColorVariable("--sidebar-foreground", sfg);
  }
  if (sfgHover) {
    applyColorVariable("--sidebar-accent-foreground", sfgHover);
  }
  if (sfgActive) {
    applyColorVariable("--sidebar-primary-foreground", sfgActive);
  }
  if (smuted) {
    applyColorVariable("--sidebar-muted-foreground", smuted);
    applyColorVariable("--muted-foreground", smuted);
  }

  // Chart colors
  for (let i = 1; i <= 5; i++) {
    const chartColor = isDark ? c(`dark_chart_${i}_color`) : c(`chart_${i}_color`);
    if (chartColor) {
      applyColorVariable(`--chart-${i}`, chartColor);
    }
  }

  // Apply border radius
  const radius = c("border_radius");
  if (radius) {
    document.documentElement.style.setProperty("--radius", radius);
  }
  // Apply box shadow
  document.documentElement.style.setProperty("--box-shadow", c("box_shadow") || "none");
}

export const BrandingProvider: FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, loading: authLoading } = useAuth();
  const [branding, setBranding] = useState<BrandingData>(defaultBranding);
  const latestRow = useRef<Record<string, unknown> | null>(null);

  const fetchBranding = useCallback(async () => {
    const { data } = await supabase.from("branding_settings").select("*").limit(1).single();

    if (!data) return;

    const row = data as unknown as Record<string, unknown>;
    latestRow.current = row;

    const str = (k: string): string | null => {
      const v = row[k];
      return typeof v === "string" && v ? v : null;
    };

    setBranding({
      appName: str("app_name") || "Predikta",
      appDescription: str("app_description") || "",
      primaryColor: str("primary_color"),
      secondaryColor: str("secondary_color"),
      backgroundColor: str("background_color"),
      foregroundColor: str("foreground_color"),
      borderColor: str("border_color"),
      sidebarColor: str("sidebar_color"),
      darkPrimaryColor: str("dark_primary_color"),
      darkSecondaryColor: str("dark_secondary_color"),
      darkBackgroundColor: str("dark_background_color"),
      darkForegroundColor: str("dark_foreground_color"),
      darkBorderColor: str("dark_border_color"),
      darkSidebarColor: str("dark_sidebar_color"),
      logoSquareUrl: str("logo_square_url"),
      logoHorizontalUrl: str("logo_horizontal_url"),
      logoDarkUrl: str("logo_dark_url"),
      logoDarkSquareUrl: str("logo_dark_square_url"),
      faviconUrl: str("favicon_url"),
      manifestThemeColor: str("manifest_theme_color"),
      manifestBackgroundColor: str("manifest_background_color"),
      defaultTheme: str("default_theme") || "system",
    });

    const isDark = document.documentElement.classList.contains("dark");
    applyBrandingColors(row, isDark);

    const faviconUrl = str("favicon_url");
    if (faviconUrl) {
      let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      link.href = faviconUrl;
    }

    const appName = str("app_name");
    if (appName) {
      document.title = appName;
    }
  }, []);

  useEffect(() => {
    fetchBranding();

    // Anon otrzymuje wyłącznie fontFamily aktywnego motywu przez whitelisted RPC.
    // Nie odczytujemy tabeli branding_themes ani metadanych importów WidgetLab.
    void supabase.rpc("get_public_branding_theme_typography").then(({ data }) => {
      if (data) applyThemeTypography(data);
    });

    const observer = new MutationObserver(() => {
      if (!latestRow.current) return;
      const nowDark = document.documentElement.classList.contains("dark");
      applyBrandingColors(latestRow.current, nowDark);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    if (authLoading || !session) {
      return () => {
        observer.disconnect();
      };
    }

    const channel = supabase
      .channel("branding-settings-live")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "branding_settings",
        },
        () => {
          void fetchBranding();
        },
      )
      .subscribe();

    return () => {
      observer.disconnect();
      void supabase.removeChannel(channel);
    };
  }, [authLoading, fetchBranding, session]);

  const value = useMemo<BrandingContextValue>(
    () => ({ ...branding, refetch: fetchBranding }),
    [branding, fetchBranding],
  );

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
};
