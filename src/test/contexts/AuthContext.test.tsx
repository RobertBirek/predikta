import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";

const mockGetSession = vi.fn();
const mockMarkProfileLastLogin = vi.fn();
const mockLogAuditEvent = vi.fn();
let authCallback: ((event: string, session: { user?: { id: string } } | null) => void) | undefined;

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: typeof authCallback) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      getSession: (...args: unknown[]) => mockGetSession(...args),
    },
  },
}));

vi.mock("@/lib/profileLastLogin", () => ({
  markProfileLastLogin: (...args: unknown[]) => mockMarkProfileLastLogin(...args),
}));

vi.mock("@/lib/auditLog", () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

describe("AuthProvider", () => {
  it("isolates private queries across account switches and ignores late session initialization", async () => {
    let finish!: (value: unknown) => void;
    mockGetSession.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    let current!: QueryClient;
    function Probe() {
      current = useQueryClient();
      return <span>{useAuth().user?.id ?? "guest"}</span>;
    }
    const view = render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </QueryClientProvider>,
    );
    act(() => authCallback?.("INITIAL_SESSION", { user: { id: "A" } }));
    const first = current;
    first.setQueryData(["journal"], "A");
    act(() => authCallback?.("TOKEN_REFRESHED", { user: { id: "A" } }));
    expect(current.getQueryData(["journal"])).toBe("A");
    act(() => authCallback?.("USER_UPDATED", { user: { id: "B" } }));
    expect(current.getQueryData(["journal"])).toBeUndefined();
    expect(first.getQueryCache().getAll()).toHaveLength(0);
    await act(async () => finish({ data: { session: { user: { id: "A" } } } }));
    expect(view.getByText("B")).toBeVisible();
    current.setQueryData(["journal"], "B");
    act(() => authCallback?.("SIGNED_OUT", null));
    expect(current.getQueryData(["journal"])).toBeUndefined();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    authCallback = undefined;
  });

  it("calls markProfileLastLogin on SIGNED_IN", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockMarkProfileLastLogin.mockResolvedValue(undefined);
    mockLogAuditEvent.mockResolvedValue(undefined);

    render(
      <AuthProvider>
        <div />
      </AuthProvider>,
    );

    await act(async () => {
      authCallback?.("SIGNED_IN", { user: { id: "user-1" }, access_token: "token-1" } as never);
      await Promise.resolve();
    });

    expect(mockMarkProfileLastLogin).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(mockLogAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ details: { method: "unknown" } })),
    );
  });

  it("calls markProfileLastLogin again for a later SIGNED_IN without SIGNED_OUT", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockMarkProfileLastLogin.mockResolvedValue(undefined);
    mockLogAuditEvent.mockResolvedValue(undefined);

    render(
      <AuthProvider>
        <div />
      </AuthProvider>,
    );

    await act(async () => {
      authCallback?.("SIGNED_IN", { user: { id: "user-1" }, access_token: "token-1" } as never);
      authCallback?.("SIGNED_IN", { user: { id: "user-2" }, access_token: "token-2" } as never);
      await Promise.resolve();
    });

    expect(mockMarkProfileLastLogin).toHaveBeenCalledTimes(2);
  });

  it("does not call markProfileLastLogin on SIGNED_OUT", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });

    render(
      <AuthProvider>
        <div />
      </AuthProvider>,
    );

    await act(async () => {
      authCallback?.("SIGNED_OUT", null);
      await Promise.resolve();
    });

    expect(mockMarkProfileLastLogin).not.toHaveBeenCalled();
  });
});
