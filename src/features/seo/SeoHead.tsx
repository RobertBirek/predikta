import { Helmet } from 'react-helmet-async';
import { useSeo } from './useSeo';
import { useBranding } from '@/contexts/BrandingContext';

export function SeoHead({ page, title, description, image }: { page: string; title?: string; description?: string; image?: string }) {
  const { settings } = useSeo();
  const branding = useBranding();
  const s = settings.find((x) => x.page === page);

  const metaTitle = title ?? s?.meta_title ?? branding.appName;
  const metaDesc = description ?? s?.meta_description ?? branding.appDescription;
  const ogImage = image ?? s?.og_image ?? branding.logoSquareUrl ?? '';

  return (
    <Helmet>
      <title>{metaTitle}</title>
      <meta name="description" content={metaDesc} />
      {ogImage && <meta property="og:image" content={ogImage} />}
      <meta property="og:title" content={metaTitle} />
      <meta property="og:description" content={metaDesc} />
    </Helmet>
  );
}
