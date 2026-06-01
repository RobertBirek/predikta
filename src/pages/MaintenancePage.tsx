import { Construction } from 'lucide-react';

type Props = {
  message?: string;
};

export default function MaintenancePage({ message }: Props) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="text-center max-w-md space-y-4">
        <Construction className="h-16 w-16 mx-auto text-muted-foreground" />
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Serwis tymczasowo niedostępny</h1>
        <p className="text-muted-foreground">
          {message || 'Trwają prace konserwacyjne. Prosimy spróbować ponownie później.'}
        </p>
      </div>
    </div>
  );
}
