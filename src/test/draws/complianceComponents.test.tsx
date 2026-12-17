// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import JackpotMeter from "@/components/draws/JackpotMeter";
import ShareCard from "@/components/draws/ShareCard";

describe("draws — komponenty compliance", () => {
  const fillText = vi.fn();

  beforeEach(() => {
    const gradient = { addColorStop: vi.fn() } as unknown as CanvasGradient;
    const context = {
      arc: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      createLinearGradient: vi.fn(() => gradient),
      fill: vi.fn(),
      fillRect: vi.fn(),
      fillText,
      lineTo: vi.fn(),
      moveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,test");
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fillText.mockReset();
  });

  it("generuje neutralną kartę bez nazwy gry i komunikatów o wygranej", () => {
    render(<ShareCard numbers={[1, 2, 3, 4, 5, 6]} historicalMatches="4" historicalValue="120,00 zł" />);

    fireEvent.click(screen.getByRole("button", { name: "Pobierz grafikę" }));

    const texts = fillText.mock.calls.map(([text]) => text);
    expect(texts).toContain("18+");
    expect(texts).toContain("Dane historyczne · cel informacyjny");
    expect(texts).toContain("Brak gwarancji wyniku lub wygranej");
    expect(texts).not.toContain("Lotto");
    expect(texts).not.toContain("trafionych losowań");
  });

  it("prezentuje poziom wartości bez komunikatu presji", () => {
    const { container } = render(<JackpotMeter current={80} max={100} />);

    expect(screen.getByText("Poziom wartości")).toBeInTheDocument();
    expect(screen.getByText("Wartość przedstawiono względem przyjętego zakresu referencyjnego.")).toBeInTheDocument();
    expect(screen.queryByText(/Gorączka kumulacji/i)).not.toBeInTheDocument();
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });
});
