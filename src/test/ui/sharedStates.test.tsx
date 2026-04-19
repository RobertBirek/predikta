import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { ErrorState } from "@/features/shared/ui/states/ErrorState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";

describe("Shared UI states", () => {
  it("T-15: LoadingState renderuje domyślną treść i wspiera custom message", () => {
    const { rerender } = render(<LoadingState />);

    expect(screen.getByText(/danych/i)).toBeInTheDocument();
    expect(screen.getByText(/pobieranie informacji/i)).toBeInTheDocument();

    rerender(<LoadingState title="Ładowanie użytkowników" description="Pobieranie listy..." />);
    expect(screen.getByText("Ładowanie użytkowników")).toBeInTheDocument();
    expect(screen.getByText("Pobieranie listy...")).toBeInTheDocument();
  });

  it("T-16: EmptyState renderuje title, description i opcjonalny action button", () => {
    render(
      <EmptyState
        title="Brak danych"
        description="Nie znaleziono rekordów."
        action={<button type="button">Dodaj rekord</button>}
      />,
    );

    expect(screen.getByText("Brak danych")).toBeInTheDocument();
    expect(screen.getByText("Nie znaleziono rekordów.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj rekord" })).toBeInTheDocument();
  });

  it("T-17: ErrorState renderuje opis błędu i uruchamia callback retry przekazany przez action", () => {
    const onRetry = vi.fn();

    render(
      <ErrorState
        description="Wystąpił błąd połączenia."
        action={
          <button type="button" onClick={onRetry}>
            Spróbuj ponownie
          </button>
        }
      />,
    );

    expect(screen.getByText("Wystąpił błąd połączenia.")).toBeInTheDocument();
    const retryButton = screen.getByRole("button", { name: "Spróbuj ponownie" });
    fireEvent.click(retryButton);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
