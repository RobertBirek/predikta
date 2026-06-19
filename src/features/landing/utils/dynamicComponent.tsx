import { getSectionType } from '../registry';
import type { LandingSectionRow } from '../types';

export function getSectionComponent(section: LandingSectionRow) {
  const builtIn = getSectionType(section.section_type);
  if (builtIn) return builtIn.component;

  return null;
}

export function renderSection(section: LandingSectionRow, className?: string) {
  const Component = getSectionComponent(section);
  if (!Component) return null;
  return <Component key={section.id} content={section.content} className={className} />;
}
