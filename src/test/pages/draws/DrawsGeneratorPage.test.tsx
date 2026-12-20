import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mockNavigate = vi.hoisted(() => vi.fn());
const mockUseDrawGames = vi.hoisted(() => vi.fn());
const mockUseGenerateSet = vi.hoisted(() => vi.fn());
const mockUseAddFavorite = vi.hoisted(() => vi.fn());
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
  useDrawGames: () => mockUseDrawGames(),
  useGenerateSet: () => mockUseGenerateSet(),
  useAddFavorite: () => mockUseAddFavorite(),
  useDrawAiConsent: () => mockUseDrawAiConsent(),
  useCreateDrawAiExplanation: () => mockUseCreateDrawAiExplanation(),
  useDrawResults: () => ({
    data: { data: [{ main_numbers: [1, 2, 3, 4, 5, 6] }, { main_numbers: [1, 2, 4, 7, 9, 10] }] },
    isLoading: false,
  }),
}));

vi.mock("@/hooks/useHasPermission", () => ({
  useHasPermission: (...args: unknown[]) => mockUseHasPermission(...args),
}));

import DrawsGeneratorPage from "@/pages/draws/DrawsGeneratorPage";

describe("DrawsGeneratorPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseDrawGames.mockReturnValue({
      data: [
        {
          id: "game-1",
          name: "Gra testowa",
          main_numbers_count: 6,
          main_numbers_min: 1,
          main_numbers_max: 49,
          special_numbers_count: 1,
          special_numbers_min: 1,
          special_numbers_max: 10,
        },
      ],
    });

    mockUseGenerateSet.mockReturnValue({
      mutateAsync: vi.fn(async () => ({ id: "set-1" })),
      isPending: false,
    });

    mockUseAddFavorite.mockReturnValue({ mutateAsync: vi.fn(async () => undefined), isPending: false });
    mockUseDrawAiConsent.mockReturnValue({ consent: true, setConsent: vi.fn() });
    mockUseCreateDrawAiExplanation.mockReturnValue({
      mutateAsync: vi.fn(async () => undefined),
      isPending: false,
    });
    mockUseHasPermission.mockReturnValue({ allowed: true, loading: false });
  });

  it("zmiana liczb unieważnia zgodę, a zapis używa próby z chwili generowania", async () => {
    render(
      <MemoryRouter initialEntries={["/draws/generator?game_id=game-1"]}>
        <DrawsGeneratorPage />
      </MemoryRouter>,
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Generuj" }), { button: 0, ctrlKey: false });
    fireEvent.change(await screen.findByLabelText(/Tryb generowania/), { target: { value: "hot" } });
    fireEvent.click(screen.getByRole("button", { name: "Generuj" }));
    fireEvent.change(screen.getByLabelText(/Tryb generowania/), { target: { value: "random" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz zestaw" }));
    await screen.findByRole("button", { name: "Wyjaśnij AI" });
    expect(mockUseDrawAiConsent.mock.results[0].value.setConsent).toHaveBeenCalledWith(false);
    expect(mockUseGenerateSet.mock.results[0].value.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "hot", sample_size: 2 }),
    );
  });
  it("saves a set and creates an AI explanation for it", async () => {
    const generateSetMutate = vi.fn(async () => ({ id: "set-1" }));
    const explainMutate = vi.fn(async () => undefined);
    mockUseGenerateSet.mockReturnValue({ mutateAsync: generateSetMutate, isPending: false });
    mockUseCreateDrawAiExplanation.mockReturnValue({ mutateAsync: explainMutate, isPending: false });

    render(
      <MemoryRouter initialEntries={["/draws/generator?game_id=game-1&numbers=1,2,3,4,5,6"]}>
        <DrawsGeneratorPage />
      </MemoryRouter>,
    );

    const save = screen.getByRole("button", { name: "Zapisz zestaw" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getAllByRole("button", { name: "1" })[1]);
    expect(save).toBeEnabled();
    fireEvent.click(save);

    // Czekamy, aż przycisk "Wyjaśnij AI" faktycznie się pojawi — renderuje się
    // dopiero po zakończeniu async `handleSave` (setSavedSetId). Inaczej test
    // ma race condition i potrafi wisieć/timeout pod obciążeniem.
    const explainButton = await screen.findByRole("button", { name: "Wyjaśnij AI" });
    expect(generateSetMutate).toHaveBeenCalledWith(expect.objectContaining({ mode: "manual" }));

    fireEvent.click(explainButton);

    await waitFor(() => {
      expect(explainMutate).toHaveBeenCalledWith({ kind: "generated_set", source_id: "set-1", consent_given: true });
      expect(mockUseDrawAiConsent.mock.results[0].value.setConsent).toHaveBeenCalledWith(false);
      expect(mockNavigate).toHaveBeenCalledWith("/draws/ai?game_id=game-1");
    });
  });
});
