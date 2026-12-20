import { beforeEach, describe, expect, it, vi } from "vitest";

const mockSetSession = vi.fn().mockResolvedValue({ error: null });

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      setSession: (...args: unknown[]) => mockSetSession(...args),
    },
  },
}));

import { loginViaApi, registerViaApi, forgotPasswordViaApi } from "@/lib/authApi";

const fetchMock = vi.fn();

beforeEach(() => {
  mockSetSession.mockClear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("authApi", () => {
  it("logs in through the backend and stores the session", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: "user-1" },
        session: { access_token: "access-token", refresh_token: "refresh-token" },
      }),
    });

    const result = await loginViaApi({ email: "jan@example.com", password: "secret" });

    expect(fetchMock).toHaveBeenCalledWith("/api/auth/login", expect.objectContaining({ method: "POST" }));
    expect(mockSetSession).toHaveBeenCalledWith({ access_token: "access-token", refresh_token: "refresh-token" });
    expect(result.user).toEqual({ id: "user-1" });
  });

  it("registers through the backend and stores the session when present", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: "user-2" },
        session: { access_token: "register-access", refresh_token: "register-refresh" },
      }),
    });

    const result = await registerViaApi({
      firstName: "Jan",
      lastName: "Kowalski",
      email: "jan@example.com",
      password: "secret",
      ageConfirmed: true,
      birthDate: "2000-02-29",
      origin: "https://app.example.com",
      acceptedLegalDocuments: [{ document_key: "terms", version: "1" }],
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/auth/register", expect.objectContaining({ method: "POST" }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ ageConfirmed: true, birthDate: "2000-02-29" });
    expect(mockSetSession).toHaveBeenCalledWith({ access_token: "register-access", refresh_token: "register-refresh" });
    expect(result.user).toEqual({ id: "user-2" });
  });

  it("requests password reset through the backend without touching the session", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });

    await forgotPasswordViaApi({ email: "jan@example.com", redirectTo: "https://app.example.com/reset-password" });

    expect(fetchMock).toHaveBeenCalledWith("/api/auth/forgot-password", expect.objectContaining({ method: "POST" }));
    expect(mockSetSession).not.toHaveBeenCalled();
  });
});
