import { useParams } from 'react-router-dom';
import { useBranding } from '@/contexts/BrandingContext';
import { useThemeSync } from '@/hooks/useThemeSync';
import { useSections } from '@/features/landing/hooks/useSections';
import SectionRenderer from '@/features/landing/components/SectionRenderer';
import type { SectionPage } from '@/features/landing/types';

export default function PreviewPage() {
  const { page = 'home' } = useParams<{ page: string }>();
  const branding = useBranding();
  useThemeSync();
  const { data: sections } = useSections(page as SectionPage);

  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-50 bg-amber-500/20 border-b border-amber-500/50 backdrop-blur text-center py-1 text-xs text-amber-700 font-medium">
        Podgląd — {page === 'home' ? 'Strona główna' : page} {branding.appName}
      </div>
      <SectionRenderer sections={sections ?? []} />
    </div>
  );
}
