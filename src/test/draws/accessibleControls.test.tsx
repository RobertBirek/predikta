// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Ai from "@/pages/draws/DrawsAiPage";
import AiVsRandom from "@/pages/draws/DrawsAiVsRandomPage";
import Analytics from "@/pages/draws/DrawsAnalyticsLabPage";
import CheckNumbers from "@/pages/draws/DrawsCheckNumbersPage";
import Compare from "@/pages/draws/DrawsCompareGamesPage";
import Dashboard from "@/pages/draws/DrawsDashboardPage";
import Dream from "@/pages/draws/DrawsDreamPage";
import { DrawReport } from "@/components/draws/DrawReport";
import Generator from "@/pages/draws/DrawsGeneratorPage";
import History from "@/pages/draws/DrawsHistoryPage";
import Import from "@/pages/draws/DrawsImportPage";
import Journal from "@/pages/draws/DrawsJournalPage";
import Locations from "@/pages/draws/DrawsLocationsPage";
import Millionaire from "@/pages/draws/DrawsMillionaireSimPage";
import MyPlays from "@/pages/draws/DrawsMyPlaysPage";
import Statistics from "@/pages/draws/DrawsStatisticsPage";
import Sync from "@/pages/draws/DrawsSyncPage";
import Winnings from "@/pages/draws/DrawsWinningsPage";

vi.mock("@/features/shared/ui/PageHeader", () => ({ PageHeader: () => null }));
vi.mock("recharts", async (original) => ({
  ...(await original<typeof import("recharts")>()),
  ResponsiveContainer: () => null,
}));
vi.mock("@/hooks/useHasPermission", () => ({ useHasPermission: () => ({ allowed: true }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "test" } } }) } },
}));
vi.mock("@/features/domains/draws/hooks", async (original) => {
  const { useDrawAiConsent } = await original<typeof import("@/features/domains/draws/hooks")>();
  const empty = () => ({ data: [] });
  const idle = () => ({ isPending: false });
  return {
    invalidateDrawImport: vi.fn(),
    useDrawGames: () => ({
      data: [
        {
          id: "g1",
          name: "Test",
          main_numbers_count: 2,
          main_numbers_min: 1,
          main_numbers_max: 6,
          special_numbers_count: 1,
          special_numbers_max: 2,
        },
      ],
    }),
    useLatestDrawPerGame: () => ({ data: { data: [] } }),
    useDrawResults: () => ({
      data: {
        data: [
          {
            id: "r",
            draw_system_id: "123",
            draw_date: "2026-01-01",
            main_numbers: [1, 2],
            draw_result_tiers: [],
          },
        ],
      },
    }),
    useUserFavorites: () => ({ data: [{ id: "f", game_id: "g1", main_numbers: [2, 4], special_numbers: [] }] }),
    useUserJournal: () => ({
      data: [{ id: "j", created_at: "2026-01-01T12:00:00Z", title: "Środa", main_numbers: [1, 2], status: "draft" }],
    }),
    useUserTransactions: () => ({
      data: { rows: [{ id: "t", title: "Styczeń", category: "deposit", amount: 10 }], total: 1 },
    }),
    useDrawAiConsent,
    useDrawAiExplanations: empty,
    useDrawGameInfos: empty,
    useDrawHighestWins: empty,
    useDrawImports: empty,
    useDrawJackpotSnapshots: empty,
    useDrawLatestResults: empty,
    useDrawLocations: empty,
    useDrawSchedules: empty,
    useDrawStatistics: empty,
    useDrawSyncJobs: empty,
    useGeneratedSets: empty,
    useTicketDraws: empty,
    useWalletSummary: () => ({}),
    useAddFavorite: idle,
    useCheckGaps: idle,
    useCheckDrawSet: () => ({ refetch: vi.fn(), isFetching: false }),
    useComputeStatistics: idle,
    useCreateDrawAiExplanation: idle,
    useCreateJournalEntry: idle,
    useCreateUserTransaction: idle,
    useDeleteFavorite: idle,
    useDeleteJournalEntry: idle,
    useDeleteUserTransaction: idle,
    useGenerateSet: idle,
    useTriggerCurrentSync: idle,
    useTriggerHighestWinsSync: idle,
    useTriggerJackpotSync: idle,
    useTriggerPrizeSync: idle,
    useTriggerSync: idle,
  };
});

function openPage(Page: React.ComponentType, url = "/") {
  render(
    <MemoryRouter initialEntries={[url]}>
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

describe("Dostępność kontrolek losowań", () => {
  it("po wysłaniu pytania ponownie wymaga zgody na przekazanie raportu", async ({ onTestFinished }) => {
    const report = {
      name: "Test",
      total: 3,
      available: 3,
      first: "2026-01-01",
      last: "2026-01-03",
      counts: [],
      trials: [],
    };
    const send = vi.fn(async () => Response.json({ report, enabled: true, answer: "Opis historyczny" }));
    vi.stubGlobal("fetch", send);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const user = openPage(() => <DrawReport gameId="g1" ai />);
    await user.type(await screen.findByLabelText("Pytanie o raport"), "Jak często?");
    const consent = screen.getByRole("checkbox", { name: /Zgadzam się na przekazanie/ });
    await user.click(consent);
    await user.click(screen.getByRole("button", { name: "Zapytaj AI" }));
    expect(await screen.findByText(/Opis historyczny/)).toBeInTheDocument();
    expect(consent).not.toBeChecked();
  });
  it("nie sugeruje istotności dla jednego losowania", async () => {
    const user = openPage(Analytics);
    await user.click(screen.getByRole("button", { name: "Test" }));
    expect(screen.queryByText("p-value")).not.toBeInTheDocument();
    expect(screen.getByText(/Za mało danych do testu/)).toBeInTheDocument();
  });
  it("odczytuje treść zgody AI po przejściu z opisu snu tabulatorem", async () => {
    const user = openPage(Dream);
    screen.getByRole("textbox", { name: /Opisz swój sen/ }).focus();
    await user.tab();
    expect(screen.getByRole("checkbox", { name: /Zgadzam się na wysłanie słów kluczowych/ })).toHaveFocus();
  });

  it.each([
    Ai,
    AiVsRandom,
    Analytics,
    CheckNumbers,
    Dashboard,
    Generator,
    History,
    Journal,
    Millionaire,
    Statistics,
    Sync,
    Winnings,
  ])("$name: wybór gry klawiaturą ogłasza aktywny filtr", async (Page) => {
    const user = openPage(Page);
    const game = screen.getByRole("button", { name: "Test" });
    game.focus();
    await user.keyboard("{Enter}");
    expect(game).toHaveAttribute("aria-pressed", "true");
    expect(game).toHaveFocus();
  });

  it("pokazuje zapisane wiersze po awarii przeliczania statystyk", async ({ onTestFinished }) => {
    vi.stubGlobal("fetch", async () =>
      Response.json(
        { status: "failed", created: 1, skipped: 0, errors: 0, total: 1, statistics_failed: true },
        { status: 500 },
      ),
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const user = openPage(Import);
    await user.upload(
      screen.getByLabelText("Wybierz plik"),
      new File(["id,data,liczby\n1,2026-01-01,1 2"], "test.csv"),
    );
    await user.click(await screen.findByRole("button", { name: /Importuj dane/ }));
    const warning = await screen.findByRole("alert");
    expect(warning).toHaveTextContent(/statystyk/);
    expect(warning).toHaveTextContent(/Zaimportowano:\s*1/);
  });
  it("pozwala przejść tabulatorem do wyboru CSV, przypisać kolumny i usunąć plik", async ({ onTestFinished }) => {
    // jsdom nie ładuje klas użytkowych Tailwinda.
    const styles = document.createElement("style");
    styles.textContent = ".hidden { display: none; }";
    document.head.append(styles);
    onTestFinished(() => styles.remove());
    const user = openPage(Import);
    const game = screen.getByRole("button", { name: "Test" });
    game.focus();
    await user.tab();
    const file = screen.getByLabelText("Wybierz plik");
    expect(file).toHaveFocus();
    expect(game).toHaveAttribute("aria-pressed", "true");
    await user.upload(file, new File(["id,data,liczby\n1,2026-01-01,1 2"], "test.csv"));
    expect(await screen.findByRole("combobox", { name: /ID losowania/ })).toHaveFocus();
    for (const name of [/Data losowania/, /Liczby główne/, /Liczby specjalne/]) {
      expect(screen.getByRole("combobox", { name })).toBeVisible();
    }
    screen.getByRole("button", { name: /Usuń plik/ }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Wybierz plik")).toHaveFocus();
  });

  it.each([Journal, MyPlays])("$name: etykiety, nazwy ikon i powrót fokusu z formularza", async (Page) => {
    const user = openPage(Page, "/?game_id=g1");
    const trigger = screen.getByRole("button", { name: /Nowy wpis|Dodaj grę/ });
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    for (const label of [/^Tytuł/, /^Liczby(?! dodatkowe)/, /Koszt/, /Wygrana/, /^Status$/, /Notatka/]) {
      expect(screen.getByLabelText(label)).toHaveAccessibleName(label);
    }
    if (Page === Journal) {
      for (const name of ["Data gry", "Liczby dodatkowe"])
        expect(screen.getByLabelText(name)).toHaveAccessibleName(name);
    }
    expect(screen.getByRole("combobox", { name: /Filtruj według statusu/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /Usuń .*Środa/ })).toBeVisible();
    screen.getByRole("button", { name: /Zamknij formularz/ }).focus();
    await user.keyboard(" ");
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("filtr gry wyświetla nazwę i pozwala wrócić do wszystkich gier", async () => {
    const user = openPage(MyPlays);
    const filter = screen.getByRole("combobox", { name: "Filtruj według gry" });
    await user.selectOptions(filter, "Test");
    expect(filter).toHaveDisplayValue("Test");
    await user.click(screen.getByRole("button", { name: "Dodaj grę" }));
    expect(screen.getByLabelText("Gra")).toHaveDisplayValue("Test");
    expect(screen.getByLabelText("Data gry")).toBeRequired();
    await user.selectOptions(filter, "");
    expect(filter).toHaveDisplayValue("Wszystkie gry");
  });

  it("nazywa pola i akcje transakcji oraz przywraca fokus na właściwej akcji", async () => {
    const user = openPage(MyPlays);
    const trigger = screen.getByRole("button", { name: "Wypłata" });
    await user.click(trigger);
    expect(screen.getByLabelText(/Kwota/)).toBeVisible();
    expect(screen.getByLabelText(/Opis/)).toBeVisible();
    expect(screen.getByRole("button", { name: /Usuń transakcję.*Styczeń/ })).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Zamknij formularz transakcji/ }));
    expect(trigger).toHaveFocus();
  });

  it("nazywa usuwany zestaw na pulpicie", async () => {
    const user = openPage(Dashboard);
    await user.click(screen.getByRole("button", { name: "Test" }));
    expect(screen.getByRole("button", { name: /Usuń .*2, 4/ })).toBeVisible();
  });

  it("rozróżnia grupy liczb generatora i ogłasza zaznaczenie spacją", async () => {
    const user = openPage(Generator, "/?game_id=g1");
    expect(screen.queryByRole("button", { name: "Zapisz zestaw" })).not.toBeInTheDocument();
    expect(screen.getByText(/Wybierz liczby \(0\/2\)/)).toBeVisible();
    const button = (name: RegExp) => within(screen.getByRole("group", { name })).getByRole("button", { name: "1" });
    button(/Wybierz liczby/).focus();
    await user.keyboard(" ");
    expect(button(/Wybierz liczby/)).toHaveAttribute("aria-pressed", "true");
    expect(button(/Liczby specjalne/)).toHaveAttribute("aria-pressed", "false");
  });

  it.each([
    [Generator, "Generuj", /Tryb generowania/],
    [Generator, "Serie", /Limit zestawów/],
    [Analytics, "Monte Carlo", /Liczba symulacji/],
    [Analytics, "Podobieństwo", /Losowanie odniesienia/],
  ] as const)("etykieta w zakładce $1", async (Page, tab, label) => {
    const user = openPage(Page);
    await user.click(screen.getByRole("button", { name: "Test" }));
    await user.click(screen.getByRole("tab", { name: tab }));
    expect(screen.getByLabelText(label)).toHaveAccessibleName(label);
  });

  it("udostępnia rozkład trafień w tabeli", async () => {
    const user = openPage(Millionaire);
    await user.click(screen.getByRole("button", { name: "Test" }));
    await user.click(screen.getByRole("button", { name: "Uruchom symulację" }));
    expect(screen.getByRole("columnheader", { name: "Trafienia główne + dodatkowe" })).toBeVisible();
  });
  it("wyjaśnia ograniczenie strategii wysokich liczb", async () => {
    const user = openPage(AiVsRandom);
    await user.click(screen.getByRole("button", { name: "Test" }));
    expect(screen.getByText(/Za mało liczb powyżej 31/)).toBeVisible();
  });

  it("rozróżnia obie gry w porównaniu", () => {
    openPage(Compare);
    for (const n of [1, 2]) expect(screen.getByRole("combobox", { name: `Gra ${n} do porównania` })).toBeVisible();
  });

  it("nazywa wyszukiwarkę miasta i wyróżnia aktywny filtr lokalizacji", async () => {
    const user = openPage(Locations);
    await user.click(screen.getByRole("button", { name: "Oddziały" }));
    expect(screen.getByRole("button", { name: "Oddziały", pressed: true })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Szukaj miasta" })).toBeVisible();
  });

  it("wiąże daty synchronizacji z etykietami", () => {
    openPage(Sync);
    expect(screen.getByLabelText("Data od")).toBeVisible();
    expect(screen.getByLabelText("Data do")).toBeVisible();
  });

  it("ogłasza rozwinięcie wiersza historii", async () => {
    const user = openPage(History);
    const row = screen.getByRole("button", { name: /#123/ });
    await user.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
  });
});
