import { describe, expect, it, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { sanitizeFontFamily, applyThemeTypography, clearThemeTypography } from "@/lib/themeTypography";
import { PrediktaMark, PrediktaLogo } from "@/components/brand/PrediktaLogo";

describe("sanitizeFontFamily", () => {
  it("cytuje pojedynczą rodzinę", () => {
    expect(sanitizeFontFamily("Inter")).toBe('"Inter"');
  });

  it("cytuje stos rodzin", () => {
    expect(sanitizeFontFamily("Space Grotesk, Inter")).toBe('"Space Grotesk", "Inter"');
  });

  it("zachowuje istniejące cytowania", () => {
    expect(sanitizeFontFamily('"JetBrains Mono"')).toBe('"JetBrains Mono"');
  });

  it("odrzuca iniekcję CSS przez średnik i nawiasy", () => {
    expect(sanitizeFontFamily("x; } body { display:none })).a(1")).toBeNull();
  });

  it("odrzuca nawiasy (funkcje CSS typu url/expr)", () => {
    expect(sanitizeFontFamily("url(http://evil/x.woff2)")).toBeNull();
  });

  it("odrzuca wartości niebędące tekstem i puste", () => {
    expect(sanitizeFontFamily(123)).toBeNull();
    expect(sanitizeFontFamily("")).toBeNull();
    expect(sanitizeFontFamily(null)).toBeNull();
  });
});

describe("applyThemeTypography", () => {
  beforeEach(() => {
    clearThemeTypography();
  });

  it("ustawia zmienne CSS dla rodzin fontów motywu", () => {
    applyThemeTypography({
      fontFamily: { sans: "Inter", heading: "Space Grotesk", mono: "JetBrains Mono" },
    });
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--font-sans")).toBe('"Inter"');
    expect(style.getPropertyValue("--font-display")).toBe('"Space Grotesk"');
    expect(style.getPropertyValue("--font-mono")).toBe('"JetBrains Mono"');
  });

  it("ignoruje niebezpieczne rodziny, nie ruszając bezpiecznych", () => {
    applyThemeTypography({
      fontFamily: { sans: "Inter", heading: "a; } html { visibility:hidden" },
    });
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--font-sans")).toBe('"Inter"');
    expect(style.getPropertyValue("--font-display")).toBe("");
  });

  it("nie rzuca dla brakującego lub błędnego payloadu", () => {
    expect(() => applyThemeTypography(null)).not.toThrow();
    expect(() => applyThemeTypography("napis")).not.toThrow();
    expect(() => applyThemeTypography({ fontFamily: null })).not.toThrow();
  });

  it("clearThemeTypography zdejmuje zmienne", () => {
    applyThemeTypography({ fontFamily: { sans: "Inter" } });
    clearThemeTypography();
    expect(document.documentElement.style.getPropertyValue("--font-sans")).toBe("");
  });
});

describe("PrediktaMark / PrediktaLogo", () => {
  it("znak z alt jest obrazem z etykietą", () => {
    render(<PrediktaMark size={32} alt="Predikta" />);
    expect(screen.getByRole("img", { name: "Predikta" })).toBeInTheDocument();
  });

  it("znak bez alt jest dekoracyjny", () => {
    const { container } = render(<PrediktaMark size={32} alt={null} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });

  it("logo poziome zawiera wordmark Predikta", () => {
    render(<PrediktaLogo />);
    expect(screen.getByText("Predikta")).toBeInTheDocument();
  });
});
