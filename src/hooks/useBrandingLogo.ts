import { useBranding } from '@/contexts/BrandingContext';
import { useTheme } from '@/contexts/ThemeContext';
import { getTransformedStorageUrlFromPublicUrl } from '@/lib/storageImageUrl';

export function useBrandingLogo() {
  const branding = useBranding();
  const { theme } = useTheme();

  const isDark = theme === 'dark' || 
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const rawSquareLogo = isDark
    ? (branding.logoDarkSquareUrl || branding.logoSquareUrl)
    : branding.logoSquareUrl;

  const rawHorizontalLogo = isDark
    ? (branding.logoDarkUrl || branding.logoHorizontalUrl)
    : branding.logoHorizontalUrl;

  const squareLogo = getTransformedStorageUrlFromPublicUrl(rawSquareLogo, {
    width: 96,
    height: 96,
    resize: 'contain',
    quality: 90,
  });

  const horizontalLogo = getTransformedStorageUrlFromPublicUrl(rawHorizontalLogo, {
    width: 320,
    height: 120,
    resize: 'contain',
    quality: 90,
  });

  return {
    squareLogo,
    horizontalLogo,
    favicon: branding.faviconUrl,
    appName: branding.appName,
    isDark,
  };
}
