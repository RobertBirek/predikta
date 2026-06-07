import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AnalyticsSettingsPage from "@/pages/admin/settings/AnalyticsSettingsPage";

const mockFrom = vi.fn();
const mockSuccess = vi.fn();
const mockError = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

vi.mock("@/features/shared/helpers/messages", () => ({
  MSG: {
    SAVED: "Zapisano zmiany",
    SAVE_ERROR: "Nie udało się zapisać zmian",
    LOAD_ERROR: "Nie udało się pobrać danych",
  },
  notify: {
    success: (...args: unknown[]) => mockSuccess(...args),
    error: (...args: unknown[]) => mockError(...args),
  },
}));

vi.mock("@/features/shared/forms/SettingsHistoryList", () => ({
  SettingsHistoryList: () => <div data-testid="settings-history" />,
}));

function mockSettingsLoad(rows: Array<{ key: string; value: unknown }> = []) {
  const inMock = vi.fn().mockResolvedValue({ data: rows, error: null });
  const selectMock = vi.fn(() => ({ in: inMock }));
  const upsertMock = vi.fn().mockResolvedValue({ error: null });

  mockFrom.mockReturnValue({
    select: selectMock,
    upsert: upsertMock,
  });

  return { inMock, upsertMock };
}

describe("AnalyticsSettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ładuje aktualną konfigurację GTM z app_settings", async () => {
    mockSettingsLoad([
      { key: "analytics.gtm_enabled", value: true },
      { key: "analytics.gtm_container_id", value: "GTM-ABC1234" },
    ]);

    render(<AnalyticsSettingsPage />);

    expect(await screen.findByDisplayValue("GTM-ABC1234")).toBeInTheDocument();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });

  it("zapisuje znormalizowany container ID", async () => {
    const { upsertMock } = mockSettingsLoad([
      { key: "analytics.gtm_enabled", value: false },
      { key: "analytics.gtm_container_id", value: "" },
    ]);

    render(<AnalyticsSettingsPage />);

    const input = await screen.findByLabelText("Container ID");
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.change(input, { target: { value: " gtm-abc1234 " } });
    fireEvent.click(screen.getByRole("button", { name: /zapisz ustawienia/i }));

    await waitFor(() => {
      expect(upsertMock).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ key: "analytics.gtm_enabled", value: true }),
          expect.objectContaining({ key: "analytics.gtm_container_id", value: "GTM-ABC1234" }),
        ]),
        { onConflict: "key" },
      );
    });
    expect(mockSuccess).toHaveBeenCalledWith("Zapisano zmiany");
  });

  it("blokuje zapis po włączeniu z nieprawidłowym GTM ID", async () => {
    const { upsertMock } = mockSettingsLoad([
      { key: "analytics.gtm_enabled", value: false },
      { key: "analytics.gtm_container_id", value: "" },
    ]);

    render(<AnalyticsSettingsPage />);

    const input = await screen.findByLabelText("Container ID");
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.change(input, { target: { value: "G-INVALID" } });
    fireEvent.click(screen.getByRole("button", { name: /zapisz ustawienia/i }));

    expect(upsertMock).not.toHaveBeenCalled();
    expect(mockError).toHaveBeenCalledWith(
      "Nieprawidłowy identyfikator GTM",
      "Podaj identyfikator w formacie GTM-XXXXXXX.",
    );
  });
});
