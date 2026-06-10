import type { BrandingData } from '@/contexts/BrandingContext';

export function formatBrandingForPrompt(branding: BrandingData): string {
  const lines: string[] = [
    '## Branding (żywe wartości z bazy)',
    `- Nazwa aplikacji: ${branding.appName}`,
    `- Opis: ${branding.appDescription}`,
    '',
    '### Kolory (light mode)',
    `- Primary: ${branding.primaryColor ?? '#—'}`,
    `- Secondary: ${branding.secondaryColor ?? '#—'}`,
    `- Background: ${branding.backgroundColor ?? '#—'}`,
    `- Foreground: ${branding.foregroundColor ?? '#—'}`,
    `- Border: ${branding.borderColor ?? '#—'}`,
    '',
    '### Kolory (dark mode)',
    `- Primary: ${branding.darkPrimaryColor ?? '#—'}`,
    `- Secondary: ${branding.darkSecondaryColor ?? '#—'}`,
    `- Background: ${branding.darkBackgroundColor ?? '#—'}`,
    `- Foreground: ${branding.darkForegroundColor ?? '#—'}`,
    `- Border: ${branding.darkBorderColor ?? '#—'}`,
    '',
    '### Logo',
    `- Logo square: ${branding.logoSquareUrl ?? '(brak)'}`,
    `- Logo horizontal: ${branding.logoHorizontalUrl ?? '(brak)'}`,
    `- Logo dark: ${branding.logoDarkUrl ?? '(brak)'}`,
    `- Favicon: ${branding.faviconUrl ?? '(brak)'}`,
    '',
  ];

  return lines.join('\n');
}

export function getProjectContext(): string {
  return [
    '## Kontekst projektu',
    '- Framework: React 18 + TypeScript',
    '- Styling: Tailwind CSS 3.4 + shadcn/ui (Radix primitives)',
    '- Ikony: lucide-react',
    '- Zarządzanie stanem: @tanstack/react-query',
    '- Tryb ciemny przez klasę "dark" na <html>',
    '- Zmienne CSS kolorów w formacie HSL (np. --primary: 221.2 83.2% 53.3%)',
    '- Wszystkie UI teksty po polsku',
  ].join('\n');
}
