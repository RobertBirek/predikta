import { render, screen } from "@testing-library/react";
import { it, expect } from "vitest";
import { ErrorState } from "@/features/shared/ui/states/ErrorState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";

it("ogłasza przejście od ładowania do błędu bez przenoszenia fokusu", () => {
  const { rerender } = render(<LoadingState title="Pobieranie historii" />);
  expect(screen.getByRole("status")).toHaveTextContent("Pobieranie historii");
  rerender(<ErrorState title="Problem z połączeniem" />);
  expect(screen.getByRole("alert")).toHaveTextContent("Problem z połączeniem");
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
