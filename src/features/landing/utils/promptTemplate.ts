import type { PromptGeneratorInput } from '../types';
import { getProjectContext } from './brandingContext';

function buildFieldSchema(input: PromptGeneratorInput): string {
  if (input.fields.length === 0) return '';
  const lines = input.fields.map(
    (f) => `- ${f.name} (${f.type}${f.required ? ', wymagane' : ''})${f.description ? ` — ${f.description}` : ''}`,
  );
  return ['', '### Pola CMS (dostępne przez props.content)', ...lines].join('\n');
}

export function buildPrompt(
  input: PromptGeneratorInput,
  brandingContext: string,
): string {
  return [
    getProjectContext(),
    '',
    brandingContext,
    '',
    '## Specyfikacja sekcji',
    `- Typ: ${input.sectionLabel}`,
    `- Opis: ${input.description}`,
    '',
    '## Kontrakt komponentu',
    '```tsx',
    'type SectionProps = {',
    '  content: Record<string, unknown>;',
    '  className?: string;',
    '}',
    '```',
    '',
    'Export default. Komponent funkcyjny React. Żadnych komentarzy w kodzie.',
    buildFieldSchema(input),
    '',
    '## Wymagania techniczne',
    '- Użyj Tailwind CSS z wartościami theme (zmienne HSL)',
    '- Obsługa dark mode przez klasę "dark" na <html>',
    '- Wszystkie teksty czytane z props.content, NIGDY nie hardcode',
    '- Jeśli pole to "image", użyj <img> z URL z contentu',
    '- Jeśli pole to "repeater", zmapuj tablicę z contentu',
    '- Dopasuj styl do brandingu (kolory, border radius, box shadow)',
    '- Brak zewnętrznych zależności poza react, tailwind, lucide-react',
  ].join('\n');
}
