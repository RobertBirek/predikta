import { LoadingArt } from "@/components/brand/illustrations";

type LoadingStateProps = {
  title?: string;
  description?: string;
  className?: string;
};

export function LoadingState({
  title = "Ładowanie danych",
  description = "Proszę czekać... trwa pobieranie informacji.",
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      className={`flex flex-col items-center justify-center gap-3 py-12 text-center ${className ?? ""}`}
    >
      <LoadingArt />
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
