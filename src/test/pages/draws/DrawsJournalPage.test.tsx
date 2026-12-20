import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { it, expect, vi } from "vitest";
import DrawsJournalPage from "@/pages/draws/DrawsJournalPage";
const save = vi.hoisted(() => vi.fn());
vi.mock("@/features/domains/draws/hooks", () => ({
  useDrawGames: () => ({
    data: [
      {
        id: "g",
        name: "Gra",
        main_numbers_min: 1,
        main_numbers_max: 9,
        main_numbers_count: 2,
        special_numbers_min: 1,
        special_numbers_max: 8,
        special_numbers_count: 1,
      },
    ],
  }),
  useUserJournal: () => ({ data: [] }),
  useCreateJournalEntry: () => ({ mutateAsync: save }),
  useDeleteJournalEntry: () => ({}),
}));
it.each(["1,1", "1,10", "1", "1,2,3", "1,2e0"])("odrzuca nieprawidłowy zestaw %s przed zapisem", (numbers) => {
  save.mockClear();
  render(
    <MemoryRouter initialEntries={["/draws/journal?game_id=g&numbers=" + numbers + "&special=7"]}>
      <DrawsJournalPage />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText(/Tytuł/), { target: { value: "Wpis" } });
  fireEvent.click(screen.getByRole("button", { name: /Zapisz/ }));
  expect(save).not.toHaveBeenCalled();
});
it.each([true, false])("zachowuje datę i liczby dodatkowe, łączy tylko niezmieniony kupon (%s)", async (unchanged) => {
  const id = "00000000-0000-4000-8000-000000000001";
  render(
    <MemoryRouter initialEntries={["/draws/journal?game_id=g&numbers=1,2&special=7&ticket=" + id]}>
      <DrawsJournalPage />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText(/Tytuł/), { target: { value: "Wpis" } });
  fireEvent.change(screen.getByLabelText("Data gry"), { target: { value: "2026-12-01" } });
  if (!unchanged) fireEvent.change(screen.getByLabelText("Liczby dodatkowe"), { target: { value: "8" } });
  fireEvent.click(screen.getByRole("button", { name: /Zapisz/ }));
  await waitFor(() =>
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        ticket_id: unchanged ? id : undefined,
        play_date: "2026-12-01T12:00:00Z",
        special_numbers: [unchanged ? 7 : 8],
      }),
    ),
  );
});
