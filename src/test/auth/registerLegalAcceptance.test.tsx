import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import RegisterPage from "@/pages/RegisterPage";

const mockRegisterViaApi = vi.fn();
const mockGetPublishedLegalDocuments = vi.fn();
const mockAcceptLegalDocuments = vi.fn();

vi.mock("@/lib/authApi", () => ({
  registerViaApi: (...args: unknown[]) => mockRegisterViaApi(...args),
}));

vi.mock("@/hooks/useBrandingLogo", () => ({
  useBrandingLogo: () => ({ horizontalLogo: null, squareLogo: null, appName: "Test" }),
}));

vi.mock("@/features/shared/helpers/messages", () => ({
  notify: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("@/lib/legalDocumentsApi", () => ({
  getPublishedLegalDocuments: (...args: unknown[]) => mockGetPublishedLegalDocuments(...args),
  acceptLegalDocuments: (...args: unknown[]) => mockAcceptLegalDocuments(...args),
  legalDocumentPath: (key: string) => {
    if (key === "terms") return "/terms";
    if (key === "security_policy") return "/security-policy";
    return "/privacy-policy";
  },
  legalDocumentLabel: (key: string) => {
    if (key === "terms") return "Regulamin";
    if (key === "security_policy") return "Polityka bezpieczeństwa";
    return "Polityka prywatności / RODO";
  },
}));

function renderRegisterPage() {
  return render(createElement(MemoryRouter, {}, createElement(RegisterPage)));
}

function fillRegisterForm() {
  fireEvent.change(screen.getByLabelText("Data urodzenia"), { target: { value: "2000-02-29" } });
  fireEvent.change(screen.getByLabelText("Imię"), { target: { value: "Jan" } });
  fireEvent.change(screen.getByLabelText("Nazwisko"), { target: { value: "Kowalski" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "jan@example.com" } });
  fireEvent.change(screen.getByLabelText("Hasło"), { target: { value: "Password1!" } });
}

describe("RegisterPage legal acceptance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPublishedLegalDocuments.mockResolvedValue([
      {
        id: "terms-1",
        document_key: "terms",
        title: "Regulamin",
        version: "1.0.0",
        is_required: true,
        show_on_auth: true,
        show_on_frontpage: true,
      },
      {
        id: "policy-1",
        document_key: "security_policy",
        title: "Polityka bezpieczeństwa",
        version: "1.0.0",
        is_required: true,
        show_on_auth: true,
        show_on_frontpage: true,
      },
      {
        id: "privacy-1",
        document_key: "privacy_policy",
        title: "Polityka prywatności / RODO",
        version: "1.0.0",
        is_required: true,
        show_on_auth: true,
        show_on_frontpage: true,
      },
    ]);
    mockRegisterViaApi.mockResolvedValue({ user: null, session: null });
  });

  it("blokuje rejestrację przy błędzie pobierania dokumentów i pozwala ponowić odczyt", async () => {
    mockGetPublishedLegalDocuments.mockRejectedValue(new Error("diagnostics"));
    renderRegisterPage();
    expect(await screen.findByRole("alert")).not.toHaveTextContent("diagnostics");
    const submit = screen.getByRole("button", { name: /zarejestruj się/i });
    expect(submit).toBeDisabled();
    mockGetPublishedLegalDocuments.mockResolvedValue([
      { id: "terms-1", document_key: "terms", title: "Regulamin", version: "2", is_required: true },
    ]);
    fireEvent.click(screen.getByRole("button", { name: /ponów/i }));
    await waitFor(() => expect(submit).toBeEnabled());
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("blokuje rejestrację bez akceptacji dokumentów", async () => {
    renderRegisterPage();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /zarejestruj się/i })).not.toBeDisabled();
    });
    fillRegisterForm();

    fireEvent.click(screen.getByRole("button", { name: /zarejestruj się/i }));

    await waitFor(() => {
      expect(screen.getByText("Akceptacja wymaganych dokumentów jest obowiązkowa")).toBeInTheDocument();
    });
    expect(mockRegisterViaApi).not.toHaveBeenCalled();
  });

  it("blokuje rejestrację bez deklaracji ukończenia 18 lat", async () => {
    renderRegisterPage();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /zarejestruj się/i })).not.toBeDisabled();
    });
    fillRegisterForm();
    fireEvent.click(screen.getAllByRole("checkbox")[0]);

    fireEvent.click(screen.getByRole("button", { name: /zarejestruj się/i }));

    await waitFor(() => {
      expect(screen.getByText("Potwierdź, że masz ukończone 18 lat")).toBeInTheDocument();
    });
    expect(mockRegisterViaApi).not.toHaveBeenCalled();
  });

  it("wysyła rejestrację z zaakceptowanymi wersjami dokumentów", async () => {
    renderRegisterPage();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /zarejestruj się/i })).not.toBeDisabled();
    });
    expect(screen.getAllByRole("link", { name: /regulamin/i })[0]).toHaveAttribute("href", "/terms");
    expect(screen.getAllByRole("link", { name: /polityka bezpieczeństwa/i })[0]).toHaveAttribute(
      "href",
      "/security-policy",
    );
    expect(screen.getAllByRole("link", { name: /rodo/i })[0]).toHaveAttribute("href", "/privacy-policy");
    fillRegisterForm();
    screen.getAllByRole("checkbox").forEach((checkbox) => fireEvent.click(checkbox));

    fireEvent.click(screen.getByRole("button", { name: /zarejestruj się/i }));

    await waitFor(() => {
      expect(mockRegisterViaApi).toHaveBeenCalled();
    });

    expect(mockRegisterViaApi.mock.calls[0][0]).toMatchObject({
      firstName: "Jan",
      lastName: "Kowalski",
      email: "jan@example.com",
      ageConfirmed: true,
      birthDate: "2000-02-29",
      acceptedLegalDocuments: [
        { document_key: "terms", version: "1.0.0" },
        { document_key: "security_policy", version: "1.0.0" },
        { document_key: "privacy_policy", version: "1.0.0" },
      ],
    });
  });
});
