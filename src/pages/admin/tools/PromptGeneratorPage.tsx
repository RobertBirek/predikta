import { PageHeader } from '@/features/shared/ui/PageHeader';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import PromptGeneratorForm from '@/features/landing/components/PromptGeneratorForm';

export default function PromptGeneratorPage() {
  return (
    <div>
      <PageHeader
        title="Generator promptu Claude Design"
        description="Generuj prompt do Claude Design na podstawie brandingu i zdefiniowanych pól CMS. Wklej prompt w Claude Design, a otrzymasz gotowy komponent React."
      />
      <SettingsSection title="Konfiguracja promptu">
        <PromptGeneratorForm />
      </SettingsSection>
    </div>
  );
}
