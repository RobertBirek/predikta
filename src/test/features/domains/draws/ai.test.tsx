import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCreateDrawAiExplanation } from "@/features/domains/draws/hooks";

const getSessionMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => getSessionMock(...args),
    },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  getSessionMock.mockResolvedValue({ data: { session: { access_token: "token-1" } } });
});

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe("useCreateDrawAiExplanation", () => {
  it("posts to the backend endpoint with auth token", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ explanation: { id: "ai-1" } }),
    });

    const { result } = renderHook(() => useCreateDrawAiExplanation(), { wrapper: createWrapper() });

    await result.current.mutateAsync({ kind: "result", source_id: "result-1", consent_given: true });
    await result.current.mutateAsync({ kind: "result", source_id: "result-1", consent_given: true });
    const keys = fetchMock.mock.calls.map(([, init]) => new Headers(init.headers).get("idempotency-key"));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).not.toBe(keys[0]);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/draws/ai/explanations",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({ Authorization: "Bearer token-1" }),
        }),
      );
    });
  });
});
