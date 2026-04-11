import { Loader2 } from 'lucide-react';

type LoadingStateProps = {
  title?: string;
  description?: string;
  className?: string;
};

export function LoadingState({
  title = 'Ładowanie danych',
  description = 'Proszę czekać... trwa pobieranie informacji.',
  className,
}: LoadingStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center gap-3 py-12 text-center ${className ?? ''}`}>
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
