import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  useDeleteGeneratedSet,
  useTriggerCurrentSync,
  useTriggerHighestWinsSync,
  useTriggerJackpotSync,
  useTriggerPrizeSync,
} from "@/features/domains/draws/hooks";

const fetchMock = vi.fn();
const deleteEqMock = vi.hoisted(() => vi.fn(async () => ({ error: null })));
const deleteMock = vi.hoisted(() => vi.fn(() => ({ eq: deleteEqMock })));
const fromMock = vi.hoisted(() => vi.fn(() => ({ delete: deleteMock })));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: fromMock,
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: "token-123" } } })),
    },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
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

describe("useTriggerCurrentSync", () => {
  it("posts to the batch sync endpoint", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: "completed",
        totals: { created: 1, updated: 0, skipped: 0, failed: 0 },
        results: [],
      }),
    });

    const { result } = renderHook(() => useTriggerCurrentSync(), { wrapper: createWrapper() });

    await result.current.mutateAsync({});

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/draws/sync-current",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer token-123" }),
      }),
    );
  });
});

describe("new dataset sync hooks", () => {
  it("includes Authorization for prizes sync", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ status: "completed", totals: {} }) });
    const { result } = renderHook(() => useTriggerPrizeSync(), { wrapper: createWrapper() });
    await result.current.mutateAsync({ game_id: "game-1" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/draws/sync-prizes",
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer token-123" }) }),
    );
  });
});

describe("new draws sync hooks", () => {
  it("posts to /api/draws/sync-prizes", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "completed" }),
    });

    const { result } = renderHook(() => useTriggerPrizeSync(), { wrapper: createWrapper() });

    await result.current.mutateAsync({ game_id: "game-1" });

    expect(fetchMock).toHaveBeenCalledWith("/api/draws/sync-prizes", expect.objectContaining({ method: "POST" }));
  });

  it("posts to /api/draws/sync-jackpots", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "completed" }),
    });

    const { result } = renderHook(() => useTriggerJackpotSync(), { wrapper: createWrapper() });

    await result.current.mutateAsync({ game_id: "game-1" });

    expect(fetchMock).toHaveBeenCalledWith("/api/draws/sync-jackpots", expect.objectContaining({ method: "POST" }));
  });

  it("posts to /api/draws/sync-highest-wins", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "completed" }),
    });

    const { result } = renderHook(() => useTriggerHighestWinsSync(), { wrapper: createWrapper() });

    await result.current.mutateAsync({ game_id: "game-1" });

    expect(fetchMock).toHaveBeenCalledWith("/api/draws/sync-highest-wins", expect.objectContaining({ method: "POST" }));
  });
});

describe("useDeleteGeneratedSet", () => {
  it("deletes a generated set by id", async () => {
    const { result } = renderHook(() => useDeleteGeneratedSet(), { wrapper: createWrapper() });

    await result.current.mutateAsync("set-1");

    expect(fromMock).toHaveBeenCalledWith("generated_sets");
    expect(deleteMock).toHaveBeenCalled();
    expect(deleteEqMock).toHaveBeenCalledWith("id", "set-1");
  });
});
