import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";

import DrawsSettingsPage from "@/pages/admin/draws/DrawsSettingsPage";

describe("DrawsSettingsPage", () => {
  it("renders settings cards describing OpenAPI coverage for 10 games", () => {
    render(
      <MemoryRouter>
        <DrawsSettingsPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/10 gier liczbowych/i)).toBeInTheDocument();
    expect(screen.getByText(/jackpoty i największe wygrane/i)).toBeInTheDocument();
    expect(screen.getByText(/katalogi i lokalizacje są poza tym planem/i)).toBeInTheDocument();
  });
});
