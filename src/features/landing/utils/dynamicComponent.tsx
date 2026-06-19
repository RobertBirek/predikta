import { getSectionType } from '../registry';
import type { LandingSectionRow } from '../types';

function UnsupportedSection() {
  return (
    <div className="rounded-lg border border-muted-foreground/20 bg-muted/30 p-6 text-center text-sm text-muted-foreground">
      <p className="font-semibold text-foreground">Sekcja niedostępna</p>
      <p className="mt-1">Ten typ sekcji nie jest wspierany w tym środowisku.</p>
    </div>
  );
}

export function getSectionComponent(section: LandingSectionRow) {
  const builtIn = getSectionType(section.section_type);
  if (builtIn) return builtIn.component;

  if (section.component_code) return UnsupportedSection;

  return null;
}

export function renderSection(section: LandingSectionRow, className?: string) {
  const Component = getSectionComponent(section);
  if (!Component) return null;
  return <Component key={section.id} content={section.content} className={className} />;
}
