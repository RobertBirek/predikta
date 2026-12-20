import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { ProviderModelDetailsDialog } from "@/pages/admin/settings/ai/components/ProviderModelDetailsDialog";
import {
  updateProviderModel,
  upsertProviderModelPricing,
  type AiProviderModel,
  type AiProviderPricing,
} from "@/lib/aiProvidersApi";
vi.mock("@/hooks/useHasPermission", () => ({ useHasPermission: () => ({ allowed: true }) }));
vi.mock("@/lib/aiProvidersApi", () => ({
  MODEL_MODALITIES: [],
  PRICING_UNIT_TYPES: ["input_token", "output_token", "cached_input_token"],
  updateProviderModel: vi.fn(),
  upsertProviderModelPricing: vi.fn(),
}));
function setup(pricingComplete: boolean) {
  vi.clearAllMocks();
  const saved = vi.fn();
  const model = { provider_id: "p", model_id: "m", display_name: "Old" } as AiProviderModel;
  const pricing = [{ model_id: "m", unit_type: "input_token", price: 7, currency: "USD" }] as AiProviderPricing[];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProviderModelDetailsDialog
        open
        model={model}
        pricing={pricing}
        pricingComplete={pricingComplete}
        onSaved={saved}
        onOpenChange={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return async () => {
    fireEvent.click(screen.getByText("Zapisz"));
    await waitFor(() => expect(saved).toHaveBeenCalled());
  };
}
it.each([true, false])("sama nazwa nie zastępuje cen (kompletność %s)", async (complete) => {
  const save = setup(complete);
  if (!complete) expect(screen.getByDisplayValue("7")).toBeDisabled();
  fireEvent.change(screen.getByDisplayValue("Old"), { target: { value: "New" } });
  await save();
  expect(updateProviderModel).toHaveBeenCalledWith(expect.objectContaining({ display_name: "New" }));
  expect(upsertProviderModelPricing).not.toHaveBeenCalled();
});
it("usunięcie ostatniej ceny wymaga wyczyszczenia pola", async () => {
  const save = setup(true);
  fireEvent.change(screen.getByDisplayValue("7"), { target: { value: "" } });
  await save();
  expect(upsertProviderModelPricing).toHaveBeenCalledWith({ provider_id: "p", model_id: "m", pricing: [] });
  expect(updateProviderModel).not.toHaveBeenCalled();
});
