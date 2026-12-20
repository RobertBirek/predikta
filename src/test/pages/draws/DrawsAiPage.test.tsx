import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockUseDrawAiConsent = vi.hoisted(() => vi.fn());
const mockUseDrawAiExplanations = vi.hoisted(() => vi.fn());
const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseHasPermission = vi.hoisted(() => vi.fn());

vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawAiConsent: () => mockUseDrawAiConsent(),
  useDrawAiExplanations: (...args: unknown[]) => mockUseDrawAiExplanations(...args),
  useDrawGames: () => mockUseDrawGames(),
}));

vi.mock("@/hooks/useHasPermission", () => ({
  useHasPermission: (...args: unknown[]) => mockUseHasPermission(...args),
}));

import DrawsAiPage from "@/pages/draws/DrawsAiPage";

describe("DrawsAiPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseDrawAiConsent.mockReturnValue({ consent: true, setConsent: vi.fn() });
    mockUseHasPermission.mockReturnValue({ allowed: true, loading: false });
    mockUseDrawGames.mockReturnValue({
      data: [{ id: "game-1", name: "Gra testowa" }],
    });
    mockUseDrawAiExplanations.mockReturnValue({
      data: [
        {
          id: "ai-1",
          user_id: "user-1",
          game_id: "game-1",
          draw_result_id: "result-1",
          generated_set_id: null,
          provider: "provider-1",
          model: "model-1",
          prompt: "prompt",
          explanation: "Wyjaśnienie AI",
          disclaimer_shown: true,
          consent_given: true,
          created_at: "2026-06-26T10:00:00Z",
          draw_games: { name: "Gra testowa" },
          draw_results: {
            id: "result-1",
            draw_date: "2026-06-26T00:00:00Z",
            draw_system_id: 42,
            main_numbers: [1, 2, 3, 4, 5, 6],
            special_numbers: [7],
          },
        },
      ],
      isLoading: false,
    });
  });

  it("renders consent and history", () => {
    render(
      <MemoryRouter>
        <DrawsAiPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("AI dla losowań")).toBeInTheDocument();
    expect(screen.getByText("Zgoda AI")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /kontekstu wybranego wyniku/ })).not.toBeInTheDocument();
    expect(screen.getByText("Wyjaśnienie AI")).toBeInTheDocument();
    expect(screen.getAllByText("Gra testowa").length).toBeGreaterThan(1);
  });

  it("shows access denied when permission is missing", () => {
    mockUseHasPermission.mockReturnValue({ allowed: false, loading: false });

    render(
      <MemoryRouter>
        <DrawsAiPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Brak dostępu do AI")).toBeInTheDocument();
  });
});
