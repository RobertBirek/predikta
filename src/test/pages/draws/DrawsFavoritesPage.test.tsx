import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockNavigate = vi.hoisted(() => vi.fn());
const mockUseUserFavorites = vi.hoisted(() => vi.fn());
const mockUseDeleteFavorite = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/features/domains/draws/hooks", () => ({
  useUserFavorites: () => mockUseUserFavorites(),
  useDeleteFavorite: () => mockUseDeleteFavorite(),
}));

import DrawsFavoritesPage from "@/pages/draws/DrawsFavoritesPage";

describe("DrawsFavoritesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseUserFavorites.mockReturnValue({
      data: [
        {
          id: "fav-1",
          user_id: "user-1",
          game_id: "game-1",
          label: "Pierwszy zestaw",
          main_numbers: [1, 2, 3, 4, 5, 6],
          special_numbers: [7],
          created_at: "2026-06-26T00:00:00Z",
          updated_at: "2026-06-26T00:00:00Z",
          draw_games: { name: "Gra testowa" },
        },
      ],
      isLoading: false,
    });

    mockUseDeleteFavorite.mockReturnValue({
      mutateAsync: vi.fn(async () => undefined),
      isPending: false,
    });
  });

  it("opens the favorite in generator with query params", () => {
    render(
      <MemoryRouter>
        <DrawsFavoritesPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Użyj w generatorze" }));

    expect(mockNavigate).toHaveBeenCalledWith(
      "/draws/generator?game_id=game-1&numbers=1%2C2%2C3%2C4%2C5%2C6&special=7",
    );
  });

  it("confirms and deletes a favorite", async () => {
    const deleteFavorite = vi.fn(async () => undefined);
    mockUseDeleteFavorite.mockReturnValue({
      mutateAsync: deleteFavorite,
      isPending: false,
    });

    render(
      <MemoryRouter>
        <DrawsFavoritesPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByLabelText("Usuń zestaw fav-1"));
    fireEvent.click(screen.getByRole("button", { name: "Usuń" }));

    await waitFor(() => {
      expect(deleteFavorite).toHaveBeenCalledWith("fav-1");
    });
  });
});
