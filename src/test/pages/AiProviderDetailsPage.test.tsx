import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import AiProviderDetailsPage from "@/pages/admin/settings/ai/AiProviderDetailsPage";

vi.mock("@/hooks/useHasPermission", () => ({ useHasPermission: () => ({ allowed: false }) }));
vi.mock("@/lib/aiProvidersApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/aiProvidersApi")>()),
  getAiProvider: async (id: string) => ({
    provider: { id, name: "Test", provider_type: "openai_native", default_currency: "USD" },
    models: Array.from({ length: 2001 }, (_, i) => ({
      id: String(i),
      provider_id: id,
      model_id: "m" + String(i).padStart(4, "0"),
      display_name: "Model " + i,
      modalities: [],
      lifecycle_status: "unknown",
    })),
    pricing: [],
    pricing_count: 0,
    sync_jobs: [],
  }),
}));

it("po wyszukaniu otwiera podgląd ostatniego z 2001 modeli", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/test"]}>
        <Routes>
          <Route path="/:providerId" element={<AiProviderDetailsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.mouseDown(await screen.findByRole("tab", { name: "Modele" }), { button: 0 });
  fireEvent.change(await screen.findByPlaceholderText(/Szukaj po ID/), { target: { value: "m2000" } });
  fireEvent.click(await screen.findByRole("button", { name: "Podgląd" }));
  expect(await screen.findByRole("dialog", { name: "Model 2000" })).toHaveTextContent("m2000");
});
