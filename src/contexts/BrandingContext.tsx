import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

type BrandingData = {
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
  defaultTheme: string;
};

const defaultBranding: BrandingData = {
  appName: 'SaaS Starter',
  appDescription: '',
  primaryColor: null, secondaryColor: null, backgroundColor: null,
  foregroundColor: null, borderColor: null, sidebarColor: null,
  darkPrimaryColor: null, darkSecondaryColor: null, darkBackgroundColor: null,
  darkForegroundColor: null, darkBorderColor: null, darkSidebarColor: null,
  logoSquareUrl: null, logoHorizontalUrl: null, logoDarkUrl: null, logoDarkSquareUrl: null, faviconUrl: null,
  defaultTheme: 'system',
};

const BrandingContext = createContext<BrandingData>(defaultBranding);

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
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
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

export function generateForegroundColor(hex: string | null): string | null {
  if (!hex) return null;
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return null;
  const r = parseInt(result[1], 16);
  const g = parseInt(result[2], 16);
  const b = parseInt(result[3], 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5 ? '222.2 47.4% 11.2%' : '210 40% 98%';
}

function applyBrandingColors(data: any, isDark: boolean) {
  const p = isDark ? data.dark_primary_color : data.primary_color;
  const s = isDark ? data.dark_secondary_color : data.secondary_color;
  const bg = isDark ? data.dark_background_color : data.background_color;
  const fg = isDark ? data.dark_foreground_color : data.foreground_color;
  const border = isDark ? data.dark_border_color : data.border_color;
  const sidebar = isDark ? data.dark_sidebar_color : data.sidebar_color;
  const destructive = isDark ? data.dark_destructive_color : data.destructive_color;
  const muted = isDark ? data.dark_muted_color : data.muted_color;

  if (p) {
    applyColorVariable('--primary', p);
    const pfg = generateForegroundColor(p);
    if (pfg) document.documentElement.style.setProperty('--primary-foreground', pfg);
    applyColorVariable('--ring', p);
    applyColorVariable('--sidebar-primary', p);
  }
  if (s) {
    applyColorVariable('--secondary', s);
    const sfg = generateForegroundColor(s);
    if (sfg) document.documentElement.style.setProperty('--secondary-foreground', sfg);
    applyColorVariable('--accent', s);
    if (sfg) document.documentElement.style.setProperty('--accent-foreground', sfg);
  }
  if (bg) {
    applyColorVariable('--background', bg);
    applyColorVariable('--card', bg);
    applyColorVariable('--popover', bg);
  }
  if (fg) {
    applyColorVariable('--foreground', fg);
    applyColorVariable('--card-foreground', fg);
    applyColorVariable('--popover-foreground', fg);
  }
  if (border) {
    applyColorVariable('--border', border);
    applyColorVariable('--input', border);
  }
  if (sidebar) {
    applyColorVariable('--sidebar-background', sidebar);
  }
  if (destructive) {
    applyColorVariable('--destructive', destructive);
    const dfg = generateForegroundColor(destructive);
    if (dfg) document.documentElement.style.setProperty('--destructive-foreground', dfg);
  }
  if (muted) {
    applyColorVariable('--muted', muted);
  }

  const hover = isDark ? data.dark_sidebar_hover_color : data.sidebar_hover_color;
  const active = isDark ? data.dark_sidebar_active_color : data.sidebar_active_color;
  const sfg = isDark ? data.dark_sidebar_foreground_color : data.sidebar_foreground_color;
  const sfgHover = isDark ? data.dark_sidebar_foreground_hover_color : data.sidebar_foreground_hover_color;
  const sfgActive = isDark ? data.dark_sidebar_foreground_active_color : data.sidebar_foreground_active_color;
  const smuted = isDark ? data.dark_sidebar_muted_foreground_color : data.sidebar_muted_foreground_color;
  if (hover) {
    applyColorVariable('--sidebar-accent', hover);
  }
  if (active) {
    applyColorVariable('--sidebar-primary', active);
    const afg = generateForegroundColor(active);
    if (afg) document.documentElement.style.setProperty('--sidebar-primary-foreground', afg);
  }
  if (sfg) {
    applyColorVariable('--sidebar-foreground', sfg);
  }
  if (sfgHover) {
    applyColorVariable('--sidebar-accent-foreground', sfgHover);
  }
  if (sfgActive) {
    applyColorVariable('--sidebar-primary-foreground', sfgActive);
  }
  if (smuted) {
    applyColorVariable('--sidebar-muted-foreground', smuted);
    applyColorVariable('--muted-foreground', smuted);
  }

  // Chart colors
  for (let i = 1; i <= 5; i++) {
    const chartColor = isDark ? data[`dark_chart_${i}_color`] : data[`chart_${i}_color`];
    if (chartColor) {
      applyColorVariable(`--chart-${i}`, chartColor);
    }
  }

  // Apply border radius
  if (data.border_radius) {
    document.documentElement.style.setProperty('--radius', data.border_radius);
  }
  // Apply box shadow
  document.documentElement.style.setProperty('--box-shadow', data.box_shadow || 'none');
}

export const BrandingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [branding, setBranding] = useState<BrandingData>(defaultBranding);

  useEffect(() => {
    const fetchBranding = async () => {
      const { data } = await supabase
        .from('branding_settings')
        .select('*')
        .limit(1)
        .single();

      if (!data) return;

      setBranding({
        appName: data.app_name || 'SaaS Starter',
        appDescription: data.app_description || '',
        primaryColor: data.primary_color,
        secondaryColor: data.secondary_color,
        backgroundColor: data.background_color,
        foregroundColor: data.foreground_color,
        borderColor: data.border_color,
        sidebarColor: data.sidebar_color,
        darkPrimaryColor: data.dark_primary_color,
        darkSecondaryColor: data.dark_secondary_color,
        darkBackgroundColor: data.dark_background_color,
        darkForegroundColor: data.dark_foreground_color,
        darkBorderColor: data.dark_border_color,
        darkSidebarColor: data.dark_sidebar_color,
        logoSquareUrl: data.logo_square_url,
        logoHorizontalUrl: data.logo_horizontal_url,
        logoDarkUrl: data.logo_dark_url,
        logoDarkSquareUrl: (data as any).logo_dark_square_url,
        faviconUrl: data.favicon_url,
        defaultTheme: (data as any).default_theme || 'system',
      });

      const isDark = document.documentElement.classList.contains('dark');
      applyBrandingColors(data, isDark);

      // Watch for theme changes
      const observer = new MutationObserver(() => {
        const nowDark = document.documentElement.classList.contains('dark');
        applyBrandingColors(data, nowDark);
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

      // Apply favicon
      if (data.favicon_url) {
        let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
        if (!link) {
          link = document.createElement('link');
          link.rel = 'icon';
          document.head.appendChild(link);
        }
        link.href = data.favicon_url;
      }

      if (data.app_name) {
        document.title = data.app_name;
      }
    };

    fetchBranding();
  }, []);

  return (
    <BrandingContext.Provider value={branding}>
      {children}
    </BrandingContext.Provider>
  );
};
