import { memo, useMemo } from 'react';
import { getSectionType } from '../registry';
import type { LandingSectionRow } from '../types';

function createDynamicComponent(code: string) {
  const renderFn = new Function(
    'React',
    'content',
    'className',
    code,
  );

  return memo(function DynamicSection({ content, className }: { content: Record<string, unknown>; className?: string }) {
    try {
      return renderFn(React, content, className);
    } catch (e) {
      return (
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-6 text-center text-sm text-destructive">
          <p className="font-semibold">Błąd renderowania sekcji</p>
          <p className="mt-1 text-xs">{(e as Error).message}</p>
        </div>
      );
    }
  });
}

const cache = new Map<string, ReturnType<typeof createDynamicComponent>>();

export function getSectionComponent(section: LandingSectionRow) {
  if (section.component_code) {
    const key = section.id;
    if (!cache.has(key)) {
      cache.set(key, createDynamicComponent(section.component_code));
    }
    return cache.get(key)!;
  }

  const builtIn = getSectionType(section.section_type);
  if (builtIn) return builtIn.component;

  return null;
}

export function renderSection(section: LandingSectionRow, className?: string) {
  const Component = getSectionComponent(section);
  if (!Component) return null;
  return <Component key={section.id} content={section.content} className={className} />;
}
