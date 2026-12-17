// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import DrawsImportPage from "@/pages/draws/DrawsImportPage";

vi.mock("@/features/shared/ui/PageHeader", () => ({ PageHeader: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "test" } } }) } },
}));
vi.mock("@/features/domains/draws/hooks", async (original) => ({
  ...(await original<typeof import("@/features/domains/draws/hooks")>()),
  useDrawGames: () => ({ data: [{ id: "game", name: "Test" }] }),
  useDrawImports: () => ({ data: [] }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([200, 500])("autoryzuje import i odświeża wyniki także po częściowym zapisie (HTTP %i)", async (status) => {
  const client = new QueryClient();
  const key = ["draws", "latest_results", "game"];
  client.setQueryData(key, []);
  const request = vi.fn(async () => Response.json({ created: 1, total: 1, errors: 0, skipped: 0 }, { status }));
  vi.stubGlobal("fetch", request);
  const { container } = render(
    <QueryClientProvider client={client}>
      <DrawsImportPage />
    </QueryClientProvider>,
  );
  const csv = new File(["id,date,numbers\n1,2026-01-01,1 2 3"], "test.csv");
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [csv] } });
  fireEvent.click(await screen.findByRole("button", { name: /Importuj dane/ }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      "/api/draws/import",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer test" }),
      }),
    ),
  );
  await waitFor(() => expect(client.getQueryState(key)?.isInvalidated).toBe(true));
});
