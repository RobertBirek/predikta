import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseDrawStatistics = vi.hoisted(() => vi.fn());
const mockUseComputeStatistics = vi.hoisted(() => vi.fn());
const mockUseDrawJackpotSnapshots = vi.hoisted(() => vi.fn());
const mockUseHasPermission = vi.hoisted(() => vi.fn());

vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => mockUseDrawGames(),
  useDrawStatistics: (...args: unknown[]) => mockUseDrawStatistics(...args),
  useComputeStatistics: () => mockUseComputeStatistics(),
  useDrawJackpotSnapshots: (...args: unknown[]) => mockUseDrawJackpotSnapshots(...args),
}));

vi.mock("@/hooks/useHasPermission", () => ({
  useHasPermission: (...args: unknown[]) => mockUseHasPermission(...args),
}));

import DrawsStatisticsPage from "@/pages/draws/DrawsStatisticsPage";

describe("DrawsStatisticsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseDrawGames.mockReturnValue({
      data: [
        {
          id: "game-1",
          name: "Gra testowa",
          main_numbers_min: 1,
          main_numbers_max: 49,
        },
      ],
    });
    mockUseDrawStatistics.mockReturnValue({
      data: {
        total_draws: 42,
        date_from: "2026-01-01T00:00:00Z",
        date_to: "2026-06-20T00:00:00Z",
        computed_at: "2026-06-26T10:00:00Z",
        frequency_main: [{ number: 7, count: 10 }],
        frequency_special: [],
        hot_numbers: [{ number: 7, count: 10 }],
        cold_numbers: [{ number: 2, count: 1 }],
      },
      isLoading: false,
      refetch: vi.fn(),
    });
    mockUseComputeStatistics.mockReturnValue({
      isPending: false,
      mutateAsync: vi.fn(),
    });
    mockUseDrawJackpotSnapshots.mockReturnValue({
      data: [],
      isLoading: false,
    });
    mockUseHasPermission.mockReturnValue({ allowed: true, loading: false });
  });

  it("identyfikuje grę, okres i wartości mapy bez najeżdżania kursorem", () => {
    render(
      <MemoryRouter>
        <DrawsStatisticsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));

    expect(screen.getByRole("heading", { name: "Gra testowa" })).toBeVisible();
    expect(screen.getByText("01.01.2026 – 20.06.2026")).toBeVisible();
    const map = screen.getByRole("list", { name: "Mapa wystąpień" });
    expect(map.children[6]).toHaveTextContent(/7\s*10×/);
    expect(map.children[0]).toHaveTextContent(/1\s*0×/);
  });

  it("triggers stats recomputation through the compute hook", async () => {
    const mutateAsync = vi.fn(async () => undefined);
    mockUseComputeStatistics.mockReturnValue({
      isPending: false,
      mutateAsync,
    });

    render(
      <MemoryRouter>
        <DrawsStatisticsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));
    fireEvent.click(screen.getByRole("button", { name: "Przelicz" }));

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith("game-1");
    });
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("hides recompute CTA without draws.manage permission", () => {
    mockUseHasPermission.mockReturnValue({ allowed: false, loading: false });

    render(
      <MemoryRouter>
        <DrawsStatisticsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));
    expect(screen.queryByRole("button", { name: "Przelicz" })).not.toBeInTheDocument();
  });
  it("otwiera statystyki wskazane w linku szczegółów gry", () => {
    render(
      <MemoryRouter initialEntries={["/draws/statistics?game_id=game-1"]}>
        <DrawsStatisticsPage />
      </MemoryRouter>,
    );
    expect(mockUseDrawStatistics).toHaveBeenCalledWith("game-1");
    expect(screen.getByRole("button", { name: "Gra testowa" })).toHaveAttribute("aria-pressed", "true");
  });

  it("porównuje dwie liczby z linku i klawiatury, z uwzględnieniem zera", () => {
    render(
      <MemoryRouter initialEntries={["/draws/statistics?game_id=game-1&compare=7,7,82"]}>
        <DrawsStatisticsPage />
      </MemoryRouter>,
    );
    const seven = screen.getByRole("button", { name: "Liczba 7, wystąpienia 10" });
    expect(seven).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("23,81%");
    fireEvent.keyDown(seven, { key: "ArrowRight" });
    const eight = screen.getByRole("button", { name: "Liczba 8, wystąpienia 0" });
    expect(eight).toHaveFocus();
    fireEvent.click(eight);
    expect(screen.getByRole("status")).toHaveTextContent("Różnica wystąpień 10");
    fireEvent.click(screen.getByRole("button", { name: "Liczba 1, wystąpienia 0" }));
    expect(seven).toHaveAttribute("aria-pressed", "false");
    expect(eight).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Wyczyść wybór" }));
    expect(eight).toHaveAttribute("aria-pressed", "false");
  });

  it("przy awarii odczytu pozwala ponowić próbę bez przeliczania", () => {
    const refetch = vi.fn();
    mockUseDrawStatistics.mockReturnValue({ isError: true, refetch });
    render(
      <MemoryRouter initialEntries={["/draws/statistics?game_id=game-1"]}>
        <DrawsStatisticsPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(refetch).toHaveBeenCalledOnce();
    expect(screen.queryByText("Brak danych statystycznych")).not.toBeInTheDocument();
  });
});
