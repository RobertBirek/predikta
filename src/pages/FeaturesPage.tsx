import { useSections } from '@/features/landing/hooks/useSections';
import SectionRenderer from '@/features/landing/components/SectionRenderer';
import { SeoHead } from '@/features/seo/SeoHead';

export default function FeaturesPage() {
  const { data: sections, isLoading } = useSections('features');

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-muted-foreground">Ładowanie...</p>
      </div>
    );
  }

  return (
    <>
      <SeoHead page="features" />
      <SectionRenderer sections={sections ?? []} />
    </>
  );
}
