import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import LoginPage from "@/pages/LoginPage";
import LoginFormSection from "@/features/landing/sections/LoginFormSection";

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/authApi", () => ({ loginViaApi: async () => ({ user: { id: "user" } }) }));
vi.mock("@/hooks/useBrandingLogo", () => ({ useBrandingLogo: () => ({ appName: "Test" }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { signOut: mocks.signOut },
    from: (table: string) => ({
      select: () => ({
        order: async () => ({ data: [] }),
        eq: () => ({ single: async () => ({ data: null, error: { code: "42501", table } }) }),
      }),
    }),
  },
}));
vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => mocks.navigate,
}));

beforeEach(() => {
  vi.clearAllMocks();
});
it.each(["login", "landing"])(
  "%s: po przyjęciu hasła przez API przechodzi do weryfikacji przed odczytem profilu",
  async (kind) => {
    const { container } = render(
      <MemoryRouter>{kind === "login" ? <LoginPage /> : <LoginFormSection content={{}} />}</MemoryRouter>,
    );
    fireEvent.change(container.querySelector("input[type=email]")!, { target: { value: "test@example.invalid" } });
    fireEvent.change(container.querySelector("input[type=password]")!, { target: { value: "test" } });
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/dashboard"));
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(screen.queryByText(/konto nieaktywne/i)).toBeNull();
  },
);
