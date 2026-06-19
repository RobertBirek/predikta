import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { applyColorVariable, generateForegroundColor, useBranding } from "@/contexts/BrandingContext";
import { notify } from '@/features/shared/helpers/messages';
import { type ThemeExtras } from "@/components/admin/BrandingThemeManager";

export type BrandingRow = {
  id: string;
  app_name: string;
  app_description: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  background_color: string | null;
  foreground_color: string | null;
  border_color: string | null;
  sidebar_color: string | null;
  dark_primary_color: string | null;
  dark_secondary_color: string | null;
  dark_background_color: string | null;
  dark_foreground_color: string | null;
  dark_border_color: string | null;
  dark_sidebar_color: string | null;
  sidebar_hover_color: string | null;
  sidebar_active_color: string | null;
  sidebar_foreground_color: string | null;
  sidebar_foreground_hover_color: string | null;
  sidebar_foreground_active_color: string | null;
  sidebar_muted_foreground_color: string | null;
  dark_sidebar_hover_color: string | null;
  dark_sidebar_active_color: string | null;
  dark_sidebar_foreground_color: string | null;
  dark_sidebar_foreground_hover_color: string | null;
  dark_sidebar_foreground_active_color: string | null;
  dark_sidebar_muted_foreground_color: string | null;
  destructive_color: string | null;
  dark_destructive_color: string | null;
  muted_color: string | null;
  dark_muted_color: string | null;
  chart_1_color: string | null;
  chart_2_color: string | null;
  chart_3_color: string | null;
  chart_4_color: string | null;
  chart_5_color: string | null;
  dark_chart_1_color: string | null;
  dark_chart_2_color: string | null;
  dark_chart_3_color: string | null;
  dark_chart_4_color: string | null;
  dark_chart_5_color: string | null;
  logo_square_url: string | null;
  logo_horizontal_url: string | null;
  logo_dark_url: string | null;
  logo_dark_square_url: string | null;
  favicon_url: string | null;
  custom_css: string | null;
  border_radius: string | null;
  box_shadow: string | null;
  box_shadow_color: string | null;
  dark_box_shadow_color: string | null;
  default_theme: string;
};

export type LogoField = "logo_square_url" | "logo_horizontal_url" | "logo_dark_url" | "logo_dark_square_url" | "favicon_url";

export const LIGHT_LOGO_FIELDS: { field: LogoField; label: string; hint: string }[] = [
  { field: "logo_square_url", label: "Logo kwadratowe (1:1)", hint: "Zalecany rozmiar: 512×512 px" },
  { field: "logo_horizontal_url", label: "Logo horyzontalne (3:1)", hint: "Zalecany rozmiar: 600×200 px" },
];

export const DARK_LOGO_FIELDS: { field: LogoField; label: string; hint: string }[] = [
  { field: "logo_dark_square_url", label: "Logo kwadratowe dark (1:1)", hint: "Zalecany rozmiar: 512×512 px" },
  { field: "logo_dark_url", label: "Logo horyzontalne dark (3:1)", hint: "Zalecany rozmiar: 600×200 px" },
];

export const COMMON_LOGO_FIELDS: { field: LogoField; label: string; hint: string }[] = [
  { field: "favicon_url", label: "Favicon", hint: "Zalecany rozmiar: 32×32 lub 64×64 px" },
];

export const LOGO_PREVIEW_TRANSFORMS: Record<LogoField, { width: number; height: number; resize: 'cover' | 'contain' }> = {
  logo_square_url: { width: 128, height: 128, resize: 'contain' },
  logo_horizontal_url: { width: 320, height: 120, resize: 'contain' },
  logo_dark_url: { width: 320, height: 120, resize: 'contain' },
  logo_dark_square_url: { width: 128, height: 128, resize: 'contain' },
  favicon_url: { width: 64, height: 64, resize: 'contain' },
};

export const LIGHT_DEFAULTS: Record<string, string> = {
  primary_color: "#1e293b",
  secondary_color: "#64748b",
  background_color: "#ffffff",
  foreground_color: "#0a0a0a",
  border_color: "#e2e8f0",
  destructive_color: "#ef4444",
  muted_color: "#f1f5f9",
  sidebar_color: "#f8fafc",
  sidebar_hover_color: "#f1f5f9",
  sidebar_active_color: "#e2e8f0",
  sidebar_foreground_color: "#3f3f46",
  sidebar_foreground_hover_color: "#0f172a",
  sidebar_foreground_active_color: "#0f172a",
  sidebar_muted_foreground_color: "#71717a",
  chart_1_color: "#2563eb",
  chart_2_color: "#16a34a",
  chart_3_color: "#eab308",
  chart_4_color: "#ec4899",
  chart_5_color: "#8b5cf6",
};

export const DARK_DEFAULTS: Record<string, string> = {
  dark_primary_color: "#e2e8f0",
  dark_secondary_color: "#1e293b",
  dark_background_color: "#0a0a0a",
  dark_foreground_color: "#f8fafc",
  dark_border_color: "#1e293b",
  dark_destructive_color: "#7f1d1d",
  dark_muted_color: "#1e293b",
  dark_sidebar_color: "#0f172a",
  dark_sidebar_hover_color: "#1e293b",
  dark_sidebar_active_color: "#334155",
  dark_sidebar_foreground_color: "#e4e4e7",
  dark_sidebar_foreground_hover_color: "#f8fafc",
  dark_sidebar_foreground_active_color: "#f8fafc",
  dark_sidebar_muted_foreground_color: "#a1a1aa",
  dark_chart_1_color: "#3b82f6",
  dark_chart_2_color: "#22c55e",
  dark_chart_3_color: "#facc15",
  dark_chart_4_color: "#f472b6",
  dark_chart_5_color: "#a78bfa",
};

export function useBrandingSettings() {
  const { refetch: refetchBranding } = useBranding();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [branding, setBranding] = useState<BrandingRow | null>(null);
  const [confirmSave, setConfirmSave] = useState(false);
  const [themeExtras, setThemeExtras] = useState<ThemeExtras | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      const { data } = await supabase.from("branding_settings").select("*").limit(1).single();
      if (data) setBranding(data as unknown as BrandingRow);
      setLoading(false);
    };
    fetchData();
  }, []);

  const handleSave = () => {
    if (!branding) return;
    setConfirmSave(true);
  };

  const executeSave = async () => {
    if (!branding) return;
    setSaving(true);
    const { id, custom_css: _custom_css, ...rest } = branding;
    const { error } = await supabase
      .from("branding_settings")
      .update(rest)
      .eq("id", id);
    setSaving(false);
    setConfirmSave(false);
    if (error) {
      notify.error(error.message);
    } else {
      await refetchBranding();
      notify.success("Branding zapisany");
    }
  };

  const update = (field: string, value: string) =>
    setBranding((b) => (b ? { ...b, [field]: value } : b));

  const loadTheme = (colorData: Record<string, string | null>, borderRadius: string, boxShadow: string) => {
    setBranding((b) => {
      if (!b) return b;
      const updated = { ...b };
      Object.entries(colorData).forEach(([key, value]) => {
        (updated as Record<string, string | null>)[key] = value;
      });
      updated.border_radius = borderRadius;
      updated.box_shadow = boxShadow;
      return updated;
    });
  };

  const applyLiveColors = useCallback(() => {
    if (!branding) return;
    const isDark = document.documentElement.classList.contains("dark");
    const p = isDark ? branding.dark_primary_color : branding.primary_color;
    const s = isDark ? branding.dark_secondary_color : branding.secondary_color;
    const bg = isDark ? branding.dark_background_color : branding.background_color;
    const fg = isDark ? branding.dark_foreground_color : branding.foreground_color;
    const border = isDark ? branding.dark_border_color : branding.border_color;
    const sidebar = isDark ? branding.dark_sidebar_color : branding.sidebar_color;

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

    const hover = isDark ? branding.dark_sidebar_hover_color : branding.sidebar_hover_color;
    const active = isDark ? branding.dark_sidebar_active_color : branding.sidebar_active_color;
    const sFg = isDark ? branding.dark_sidebar_foreground_color : branding.sidebar_foreground_color;
    const sFgHover = isDark ? branding.dark_sidebar_foreground_hover_color : branding.sidebar_foreground_hover_color;
    const sFgActive = isDark ? branding.dark_sidebar_foreground_active_color : branding.sidebar_foreground_active_color;
    const sMuted = isDark ? branding.dark_sidebar_muted_foreground_color : branding.sidebar_muted_foreground_color;

    if (hover) applyColorVariable("--sidebar-accent", hover);
    if (active) {
      applyColorVariable("--sidebar-primary", active);
      const afg = generateForegroundColor(active);
      if (afg) document.documentElement.style.setProperty("--sidebar-primary-foreground", afg);
    }
    if (sFg) applyColorVariable("--sidebar-foreground", sFg);
    if (sFgHover) applyColorVariable("--sidebar-accent-foreground", sFgHover);
    if (sFgActive) applyColorVariable("--sidebar-primary-foreground", sFgActive);
    if (sMuted) applyColorVariable("--sidebar-muted-foreground", sMuted);

    const destructive = isDark ? branding.dark_destructive_color : branding.destructive_color;
    if (destructive) {
      applyColorVariable("--destructive", destructive);
      const dfg = generateForegroundColor(destructive);
      if (dfg) document.documentElement.style.setProperty("--destructive-foreground", dfg);
    }
    const muted = isDark ? branding.dark_muted_color : branding.muted_color;
    if (muted) applyColorVariable("--muted", muted);

    for (let i = 1; i <= 5; i++) {
      const chartColor = isDark ? (branding as Record<string, string | null>)[`dark_chart_${i}_color`] : (branding as Record<string, string | null>)[`chart_${i}_color`];
      if (chartColor) applyColorVariable(`--chart-${i}`, chartColor);
    }

    if (branding.border_radius) {
      document.documentElement.style.setProperty("--radius", branding.border_radius);
    }
    document.documentElement.style.setProperty("--box-shadow", branding.box_shadow || "none");

    const globalOverrides = (themeExtras?.overrides?.global ?? {}) as Record<string, unknown>;
    const statusMap: Array<[string, string]> = [
      ['success', '--success'],
      ['warning', '--warning'],
      ['info', '--info'],
      ['overlay', '--overlay'],
    ];
    statusMap.forEach(([key, cssVar]) => {
      const v = globalOverrides[key];
      if (typeof v === 'string' && v) {
        applyColorVariable(cssVar, v);
        if (key !== 'overlay') {
          const fg = generateForegroundColor(v);
          if (fg) document.documentElement.style.setProperty(`${cssVar}-foreground`, fg);
        }
      }
    });
  }, [branding, themeExtras]);

  useEffect(() => {
    applyLiveColors();
  }, [applyLiveColors]);

  return {
    loading,
    saving,
    branding,
    confirmSave,
    themeExtras,
    setThemeExtras,
    setConfirmSave,
    handleSave,
    executeSave,
    update,
    loadTheme,
  };
}
