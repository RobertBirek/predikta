import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { ErrorState } from "@/features/shared/ui/states/ErrorState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";

/**
 * Phase 3 smoke tests dla shared UI states — uzupełniają T-15/T-16/T-17
 * o defaulty, opcjonalne propsy i akcesoryjne elementy (icon, accessibility).
 */

describe("Phase 3 smoke: shared UI states", () => {
  it("P3-UI-01: LoadingState ma domyślny polski tytuł i animowany spinner", () => {
    const { container } = render(<LoadingState />);
    expect(screen.getByText("Ładowanie danych")).toBeInTheDocument();
    expect(container.querySelector(".animate-spin")).toBeTruthy();
  });

  it("P3-UI-02: EmptyState bez description i action renderuje sam tytuł", () => {
    render(<EmptyState title="Brak rekordów" />);
    expect(screen.getByText("Brak rekordów")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("P3-UI-03: EmptyState renderuje opcjonalną ikonę", () => {
    render(
      <EmptyState
        title="Brak rekordów"
        icon={<svg data-testid="empty-icon" />}
      />,
    );
    expect(screen.getByTestId("empty-icon")).toBeInTheDocument();
  });

  it("P3-UI-04: ErrorState ma domyślny polski tytuł i opis", () => {
    render(<ErrorState />);
    expect(screen.getByText("Wystąpił błąd")).toBeInTheDocument();
    expect(screen.getByText(/Spróbuj ponownie za chwilę/i)).toBeInTheDocument();
  });

  it("P3-UI-05: ErrorState bez action nie renderuje przycisku", () => {
    render(<ErrorState description="Brak połączenia" />);
    expect(screen.getByText("Brak połączenia")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("P3-UI-06: LoadingState wspiera className dla layoutu", () => {
    const { container } = render(<LoadingState className="my-custom-class" />);
    expect(container.querySelector(".my-custom-class")).toBeTruthy();
  });
});
