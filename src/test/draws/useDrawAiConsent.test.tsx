// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDrawAiConsent } from "@/features/domains/draws/hooks";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const legacyKey = "predikta.draws.ai.consent";

describe("useDrawAiConsent", () => {
  afterEach(() => localStorage.removeItem(legacyKey));

  it("ignoruje dawną zgodę wspólną dla wszystkich kont", () => {
    localStorage.setItem(legacyKey, "true");
    const { result } = renderHook(useDrawAiConsent);
    expect(result.current.consent).toBe(false);
  });

  it("pozwala udzielić i cofnąć zgodę bez zapisu w localStorage", () => {
    const { result } = renderHook(useDrawAiConsent);
    expect(result.current.consent).toBe(false);
    act(() => result.current.setConsent(true));
    expect(result.current.consent).toBe(true);
    expect(localStorage.getItem(legacyKey)).toBeNull();
    act(() => result.current.setConsent(false));
    expect(result.current.consent).toBe(false);
    expect(localStorage.getItem(legacyKey)).toBeNull();
  });

  it("nie przenosi zgody po ponownym zamontowaniu ekranu przy zmianie sesji", () => {
    const first = renderHook(useDrawAiConsent);
    act(() => first.result.current.setConsent(true));
    first.unmount();
    const next = renderHook(useDrawAiConsent);
    expect(next.result.current.consent).toBe(false);
  });
});
