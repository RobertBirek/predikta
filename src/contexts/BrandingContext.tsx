import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

type BrandingData = {
  appName: string;
  appDescription: string;
  primaryColor: string | null;
  secondaryColor: string | null;
  backgroundColor: string | null;
  logoSquareUrl: string | null;
  logoHorizontalUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
};

const defaultBranding: BrandingData = {
  appName: 'SaaS Starter',
  appDescription: '',
  primaryColor: null,
  secondaryColor: null,
  backgroundColor: null,
  logoSquareUrl: null,
  logoHorizontalUrl: null,
  logoDarkUrl: null,
  faviconUrl: null,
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
  // Relative luminance
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5 ? '222.2 47.4% 11.2%' : '210 40% 98%';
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

      const brandingData: BrandingData = {
        appName: data.app_name || 'SaaS Starter',
        appDescription: data.app_description || '',
        primaryColor: data.primary_color,
        secondaryColor: data.secondary_color,
        backgroundColor: data.background_color,
        logoSquareUrl: data.logo_square_url,
        logoHorizontalUrl: data.logo_horizontal_url,
        logoDarkUrl: data.logo_dark_url,
        faviconUrl: data.favicon_url,
      };

      setBranding(brandingData);

      // Apply primary color to CSS variables
      if (data.primary_color) {
        applyColorVariable('--primary', data.primary_color);
        const fg = generateForegroundColor(data.primary_color);
        if (fg) document.documentElement.style.setProperty('--primary-foreground', fg);

        // Also apply to ring and sidebar-primary
        applyColorVariable('--ring', data.primary_color);
        applyColorVariable('--sidebar-primary', data.primary_color);
      }

      // Apply secondary color
      if (data.secondary_color) {
        applyColorVariable('--secondary', data.secondary_color);
        const fg = generateForegroundColor(data.secondary_color);
        if (fg) document.documentElement.style.setProperty('--secondary-foreground', fg);

        applyColorVariable('--accent', data.secondary_color);
        if (fg) document.documentElement.style.setProperty('--accent-foreground', fg);
      }

      // Apply background color
      if (data.background_color) {
        applyColorVariable('--background', data.background_color);
        applyColorVariable('--card', data.background_color);
        const fg = generateForegroundColor(data.background_color);
        if (fg) {
          document.documentElement.style.setProperty('--foreground', fg);
          document.documentElement.style.setProperty('--card-foreground', fg);
        }
      }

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

      // Apply app name to title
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
