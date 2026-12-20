// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import DrawsImportPage from "@/pages/draws/DrawsImportPage";

vi.mock("@/features/shared/ui/PageHeader", () => ({ PageHeader: () => null }));
const getSession = vi.hoisted(() =>
  vi.fn(async () => ({ data: { session: { access_token: "test" } as { access_token: string } | null } })),
);
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession } },
}));
vi.mock("@/features/domains/draws/hooks", async (original) => ({
  ...(await original<typeof import("@/features/domains/draws/hooks")>()),
  useDrawGames: () => ({ data: [{ id: "game", name: "Test" }] }),
  useDrawImports: () => ({ data: [] }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  [0, /zaloguj/i],
  [401, /zaloguj/i],
  [403, /uprawnień/i],
  [400, /nieprawidłowe/i],
  [502, /potwierdzić importu/i],
] as const)("rozróżnia odmowę i brak odpowiedzi (%s)", async (status, message) => {
  if (!status) getSession.mockResolvedValueOnce({ data: { session: null } });
  const request = vi.fn(async () => new Response("error", { status: status || 500 }));
  vi.stubGlobal("fetch", request);
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <DrawsImportPage />
    </QueryClientProvider>,
  );
  const csv = new File(["id,date,numbers\n1,2026-01-01,1 2 3"], "test.csv");
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [csv] } });
  await screen.findByRole("cell", { name: "2026-01-01" });
  fireEvent.click(screen.getByRole("button", { name: /Importuj dane/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(request).toHaveBeenCalledTimes(status ? 1 : 0);
});

it.each([200, 500])("autoryzuje import i odświeża wyniki także po częściowym zapisie (HTTP %i)", async (status) => {
  const client = new QueryClient();
  const key = ["draws", "latest_results", "game"];
  client.setQueryData(key, []);
  const request = vi.fn(async () =>
    Response.json(
      {
        status: status === 200 ? "completed_with_errors" : "failed",
        created: 1,
        total: 2,
        errors: 1,
        skipped: 0,
        statistics_failed: status === 500,
      },
      { status },
    ),
  );
  vi.stubGlobal("fetch", request);
  const { container } = render(
    <QueryClientProvider client={client}>
      <DrawsImportPage />
    </QueryClientProvider>,
  );
  const csv = new File(["id,date,numbers\n1,2026-01-01,1 2 3\n2,2026-01-02,1 1 1"], "test.csv");
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [csv] } });
  // FileReader odczytuje plik asynchronicznie. Poczekaj na podgląd wierszy.
  await screen.findByRole("cell", { name: "2026-01-02" }, { timeout: 5000 });
  fireEvent.click(screen.getByRole("button", { name: /Importuj dane/ }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      "/api/draws/import",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer test" }),
      }),
    ),
  );
  await waitFor(() => expect(client.getQueryState(key)?.isInvalidated).toBe(true));
  const report = await screen.findByRole("alert");
  expect(report).toHaveTextContent(/Zaimportowano:\s*1/);
  expect(report).toHaveTextContent(status === 200 ? /Import częściowy/ : /przeliczyć statystyk/);
});
