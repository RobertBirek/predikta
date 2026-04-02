import { useBranding } from '@/contexts/BrandingContext';
import { useTheme } from '@/contexts/ThemeContext';

export function useBrandingLogo() {
  const branding = useBranding();
  const { theme } = useTheme();

  const isDark = theme === 'dark' || 
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const squareLogo = isDark
    ? (branding.logoDarkSquareUrl || branding.logoSquareUrl)
    : branding.logoSquareUrl;

  const horizontalLogo = isDark
    ? (branding.logoDarkUrl || branding.logoHorizontalUrl)
    : branding.logoHorizontalUrl;

  return {
    squareLogo,
    horizontalLogo,
    favicon: branding.faviconUrl,
    appName: branding.appName,
    isDark,
  };
}
