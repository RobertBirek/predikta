import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "@/pages/SettingsPage";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  session: vi.fn(),
  download: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  user: { id: "a" },
}));
vi.mock("@/hooks/useProfile", () => ({ useProfile: () => undefined }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/features/shared/ui/PageHeader", () => ({ PageHeader: () => null }));
vi.mock("@/features/shared/helpers/messages", () => ({ notify: { error: mocks.error, success: mocks.success } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    auth: { getSession: mocks.session },
    storage: { from: () => ({ download: mocks.download }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  },
}));

describe("Prywatność konta", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.mockResolvedValue({ data: { session: { user: mocks.user } } });
    mocks.rpc.mockResolvedValue({ data: { version: 2, user_id: "a", avatars: ["a/avatar.webp"] } });
    mocks.download.mockResolvedValue({ data: new Blob(["abc"], { type: "image/webp" }) });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = vi.fn(() => "blob:test");
        static revokeObjectURL = vi.fn();
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("nie przesyła wniosku przed potwierdzeniem", async () => {
    render(<SettingsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Złóż wniosek o usunięcie/ }));
    expect(mocks.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Złóż wniosek" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("request_account_erasure"));
  });

  it.each(["zmiana konta", "brak pliku", "sukces"])("eksport: %s", async (scenario) => {
    render(<SettingsPage />);
    const button = await screen.findByRole("button", { name: /Pobierz moje dane/ });
    if (scenario === "zmiana konta") mocks.session.mockResolvedValue({ data: { session: { user: { id: "b" } } } });
    if (scenario === "brak pliku") mocks.download.mockResolvedValue({ error: new Error() });
    fireEvent.click(button);
    if (scenario !== "sukces") {
      await waitFor(() => expect(mocks.error).toHaveBeenCalled());
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      return;
    }
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled());
    const [blob] = vi.mocked(URL.createObjectURL).mock.calls[0];
    const reader = new FileReader();
    reader.readAsText(blob as Blob);
    await waitFor(() => expect(reader.result).toContain("data:image/webp;base64,YWJj"));
  });
});
