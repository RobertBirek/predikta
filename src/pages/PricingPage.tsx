import { useSections } from '@/features/landing/hooks/useSections';
import SectionRenderer from '@/features/landing/components/SectionRenderer';
import { SeoHead } from '@/features/seo/SeoHead';

export default function PricingPage() {
  const { data: sections, isLoading } = useSections('pricing');

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-muted-foreground">Ładowanie...</p>
      </div>
    );
  }

  return (
    <>
      <SeoHead page="pricing" />
      <SectionRenderer sections={sections ?? []} />
    </>
  );
}
