import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockNavigate = vi.hoisted(() => vi.fn());
const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseDrawResults = vi.hoisted(() => vi.fn());
const mockUseDrawAiConsent = vi.hoisted(() => vi.fn());
const mockUseCreateDrawAiExplanation = vi.hoisted(() => vi.fn());
const mockUseHasPermission = vi.hoisted(() => vi.fn());

vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => mockUseDrawGames(),
  useDrawResults: (...args: unknown[]) => mockUseDrawResults(...args),
  useDrawAiConsent: () => mockUseDrawAiConsent(),
  useCreateDrawAiExplanation: () => mockUseCreateDrawAiExplanation(),
}));

vi.mock("@/hooks/useHasPermission", () => ({
  useHasPermission: (...args: unknown[]) => mockUseHasPermission(...args),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

import DrawsHistoryPage from "@/pages/draws/DrawsHistoryPage";

describe("DrawsHistoryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseDrawGames.mockReturnValue({
      data: [{ id: "game-1", name: "Gra testowa" }],
    });

    mockUseDrawResults.mockReturnValue({
      data: {
        data: [
          {
            id: "result-1",
            game_id: "game-1",
            draw_system_id: 42,
            draw_date: "2026-06-26T00:00:00Z",
            main_numbers: [1, 2, 3, 4, 5, 6],
            special_numbers: [7],
            draw_result_tiers: [
              {
                id: "tier-1",
                tier_label: "Jackpot",
                winners_count: 1,
                prize_amount: 5000000,
                currency: "PLN",
              },
            ],
          },
        ],
      },
      isLoading: false,
    });

    mockUseDrawAiConsent.mockReturnValue({ consent: true, setConsent: vi.fn() });
    mockUseCreateDrawAiExplanation.mockReturnValue({
      mutateAsync: vi.fn(async () => undefined),
      isPending: false,
    });
    mockUseHasPermission.mockReturnValue({ allowed: true, loading: false });
  });

  it("opens a result and creates an AI explanation", async () => {
    const mutateAsync = vi.fn(async () => undefined);
    mockUseCreateDrawAiExplanation.mockReturnValue({ mutateAsync, isPending: false });

    render(
      <MemoryRouter>
        <DrawsHistoryPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /26\.06\.2026/ }));

    // Czekamy na pojawienie się przycisku "Wyjaśnij AI" po rozwinięciu karty,
    // zamiast klikać od razu — eliminuje race condition pod obciążeniem.
    const explainButton = await screen.findByRole("button", { name: "Wyjaśnij AI" });
    fireEvent.click(explainButton);

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith({ kind: "result", source_id: "result-1", consent_given: true });
      expect(mockNavigate).toHaveBeenCalledWith("/draws/ai?game_id=game-1");
    });
  });
});
