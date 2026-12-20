import type { ReactNode } from "react";
import { ErrorArt } from "@/components/brand/illustrations";
import { Button } from "@/components/ui/button";

type ErrorStateProps = {
  title?: string;
  description?: string;
  action?: ReactNode;
};

export function ErrorState({
  title = "Wystąpił błąd",
  description = "Nie udało się pobrać danych. Spróbuj ponownie za chwilę.",
  action,
}: ErrorStateProps) {
  return (
    <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center">
      <ErrorArt className="mx-auto mb-3" width={110} />
      <p className="font-medium text-destructive">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ReadError({ what, retry }: { what: string; retry: () => unknown }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm">
      Nie udało się pobrać {what}.
      <Button type="button" variant="outline" onClick={() => void retry()}>
        Ponów
      </Button>
    </div>
  );
}
