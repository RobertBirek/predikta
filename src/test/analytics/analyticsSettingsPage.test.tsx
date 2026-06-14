import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import AnalyticsSettingsPage from "@/pages/admin/settings/AnalyticsSettingsPage";

const mockFetch = vi.fn();
const mockSave = vi.fn();

vi.mock("@/features/analytics/api", () => ({
  fetchAnalyticsSettings: (...args: unknown[]) => mockFetch(...args),
  saveAnalyticsSettings: (...args: unknown[]) => mockSave(...args),
}));

function mockSettingsLoad(overrides: Partial<{ gtm_id: string; ga_id: string }> = {}) {
  mockFetch.mockResolvedValue({ gtm_id: "", ga_id: "", ...overrides });
}

function renderWithRouter() {
  return render(<MemoryRouter><AnalyticsSettingsPage /></MemoryRouter>);
}

describe("AnalyticsSettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ładuje aktualną konfigurację GTM z API", async () => {
    mockSettingsLoad({ gtm_id: "GTM-ABC1234", ga_id: "G-XXXXXXXXXX" });

    renderWithRouter();

    expect(await screen.findByDisplayValue("GTM-ABC1234")).toBeInTheDocument();
    expect(screen.getByDisplayValue("G-XXXXXXXXXX")).toBeInTheDocument();
  });

  it("zapisuje wartości z formularza do API", async () => {
    mockSettingsLoad();

    renderWithRouter();

    const gtmInput = await screen.findByLabelText("Google Tag Manager ID");
    const gaInput = screen.getByLabelText("Google Analytics ID");

    fireEvent.change(gtmInput, { target: { value: "GTM-ABC1234" } });
    fireEvent.change(gaInput, { target: { value: "G-XXXXXXXXXX" } });
    fireEvent.click(screen.getByRole("button", { name: /zapisz/i }));

    await waitFor(() => {
      expect(mockSave).toHaveBeenCalledWith({
        gtm_id: "GTM-ABC1234",
        ga_id: "G-XXXXXXXXXX",
      });
    });
  });

  it("wyświetla pusty formularz gdy API zwraca błąd", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetch.mockRejectedValue(new Error("API error"));

    renderWithRouter();

    const gtmInput = await screen.findByLabelText("Google Tag Manager ID");
    expect(gtmInput).toHaveValue("");
  });
});
