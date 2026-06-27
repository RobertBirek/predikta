import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockNavigate = vi.hoisted(() => vi.fn());
const mockUseGeneratedSets = vi.hoisted(() => vi.fn());
const mockUseDeleteGeneratedSet = vi.hoisted(() => vi.fn());
const mockUseDrawAiConsent = vi.hoisted(() => vi.fn());
const mockUseCreateDrawAiExplanation = vi.hoisted(() => vi.fn());
const mockUseHasPermission = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/features/domains/draws/hooks", () => ({
  useGeneratedSets: () => mockUseGeneratedSets(),
  useDeleteGeneratedSet: () => mockUseDeleteGeneratedSet(),
  useDrawAiConsent: () => mockUseDrawAiConsent(),
  useCreateDrawAiExplanation: () => mockUseCreateDrawAiExplanation(),
}));

vi.mock("@/hooks/useHasPermission", () => ({
  useHasPermission: (...args: unknown[]) => mockUseHasPermission(...args),
}));

import DrawsTicketsPage from "@/pages/draws/DrawsTicketsPage";

describe("DrawsTicketsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseGeneratedSets.mockReturnValue({
      data: [
        {
          id: "set-1",
          user_id: "user-1",
          game_id: "game-1",
          generation_mode: "random",
          main_numbers: [1, 2, 3, 4, 5, 6],
          special_numbers: [7],
          filters_json: {},
          ai_used: true,
          disclaimer_shown: true,
          comparison_group_id: null,
          created_at: "2026-06-26T00:00:00Z",
          updated_at: "2026-06-26T00:00:00Z",
          draw_games: { name: "Gra testowa" },
        },
      ],
      isLoading: false,
    });

    mockUseDeleteGeneratedSet.mockReturnValue({
      mutateAsync: vi.fn(async () => undefined),
      isPending: false,
    });

    mockUseDrawAiConsent.mockReturnValue({ consent: true, setConsent: vi.fn() });
    mockUseCreateDrawAiExplanation.mockReturnValue({ mutateAsync: vi.fn(async () => undefined), isPending: false });
    mockUseHasPermission.mockReturnValue({ allowed: true, loading: false });
  });

  it("opens the ticket in generator and journal", () => {
    render(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Użyj w generatorze" }));
    fireEvent.click(screen.getByRole("button", { name: "Zapisz w dzienniku" }));

    expect(mockNavigate).toHaveBeenNthCalledWith(1, "/draws/generator?game_id=game-1&numbers=1,2,3,4,5,6&special=7");
    expect(mockNavigate).toHaveBeenNthCalledWith(
      2,
      "/draws/journal?game_id=game-1&numbers=1%2C2%2C3%2C4%2C5%2C6&special=7",
    );
  });

  it("confirms and deletes a ticket", async () => {
    const deleteGeneratedSet = vi.fn(async () => undefined);
    mockUseDeleteGeneratedSet.mockReturnValue({
      mutateAsync: deleteGeneratedSet,
      isPending: false,
    });

    render(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByLabelText("Usuń kupon set-1"));
    fireEvent.click(screen.getByRole("button", { name: "Usuń" }));

    await waitFor(() => {
      expect(deleteGeneratedSet).toHaveBeenCalledWith("set-1");
    });
  });

  it("creates an AI explanation for a saved ticket", async () => {
    const explainMutate = vi.fn(async () => undefined);
    mockUseCreateDrawAiExplanation.mockReturnValue({ mutateAsync: explainMutate, isPending: false });

    render(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Wyjaśnij AI" }));

    await waitFor(() => {
      expect(explainMutate).toHaveBeenCalledWith({ kind: "generated_set", source_id: "set-1", consent_given: true });
      expect(mockNavigate).toHaveBeenCalledWith("/draws/ai?game_id=game-1");
    });
  });

  it("hides AI actions when permission is missing", () => {
    mockUseHasPermission.mockReturnValue({ allowed: false, loading: false });

    render(
      <MemoryRouter>
        <DrawsTicketsPage />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("button", { name: "Wyjaśnij AI" })).not.toBeInTheDocument();
  });
});
