import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import LegalAcceptancePage from "@/pages/LegalAcceptancePage";
import LegalDocumentPage from "@/pages/LegalDocumentPage";
import { ResponsibleUse } from "@/pages/PrivacyInfo";

const { readStatus, readDocument } = vi.hoisted(() => ({ readStatus: vi.fn(), readDocument: vi.fn() }));
vi.mock("@/lib/legalDocumentsApi", () => ({
  getRequiredLegalAcceptanceState: readStatus,
  getPublishedLegalDocument: readDocument,
}));
vi.mock("@/hooks/useBrandingLogo", () => ({ useBrandingLogo: () => ({ appName: "Predikta" }) }));
vi.mock("@/contexts/AuthContext", () => {
  const user = { id: "member" };
  return { useAuth: () => ({ user, loading: false }) };
});

it("błąd weryfikacji zgód nie oznacza zaakceptowania dokumentów", async () => {
  readStatus.mockRejectedValueOnce(new Error("diagnostics")).mockResolvedValueOnce({ missingDocuments: [] });
  render(
    <MemoryRouter>
      <LegalAcceptancePage />
    </MemoryRouter>,
  );
  expect(await screen.findByRole("alert")).not.toHaveTextContent("diagnostics");
  expect(screen.queryByText(/wszystkie wymagane dokumenty są zaakceptowane/i)).toBeNull();
  expect(screen.queryByRole("button", { name: "Przejdź dalej" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Ponów" }));
  expect(await screen.findByRole("button", { name: "Przejdź dalej" })).toBeEnabled();
});

it("odróżnia nieudany odczyt dokumentu od braku publikacji", async () => {
  readDocument.mockRejectedValueOnce(new Error("diagnostics")).mockResolvedValueOnce(null);
  render(
    <MemoryRouter>
      <LegalDocumentPage documentKey="terms" />
    </MemoryRouter>,
  );
  expect(await screen.findByRole("alert")).not.toHaveTextContent("diagnostics");
  expect(screen.queryByText(/nie jest jeszcze opublikowany/i)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Ponów" }));
  expect(await screen.findByText(/nie jest jeszcze opublikowany/i)).toBeVisible();
});

it("wskazuje źródło pomocy przy uzależnieniu i wyjaśnia użycie nazw gier", () => {
  render(<ResponsibleUse />);
  expect(screen.getByRole("link", { name: /uzależnie/i })).toHaveAttribute(
    "href",
    "https://www.uzaleznieniabehawioralne.pl/",
  );
  expect(screen.getByText(/nie jest powiązana/i)).toBeVisible();
});
