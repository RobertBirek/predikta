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

  it("renders source and phase 1 coverage summary for synced datasets", () => {
    render(
      <MemoryRouter>
        <DrawsStatisticsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gra testowa" }));

    expect(screen.getByText(/Statystyki bazują na lokalnie znormalizowanych/i)).toBeInTheDocument();
    expect(screen.getByText(/Etap 1 obejmuje 10 gier liczbowych/i)).toBeInTheDocument();
    expect(screen.getByText(/wygrane, kumulacje i największe wygrane/i)).toBeInTheDocument();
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
});
