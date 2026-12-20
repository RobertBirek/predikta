import { it, expect, vi } from "vitest";
import { setCookieConsent } from "@/lib/cookieConsent";
import { trackPage } from "@/features/section-analytics/api";
const insert = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ insert }) } }));
it("używa tej samej sesji na czterech stronach, a po cofnięciu zgody zapomina identyfikator", async () => {
  setCookieConsent("accepted");
  await Promise.all(["/", "/blog", "/kontakt", "/cennik"].map((page) => trackPage(page, "view")));
  const first = insert.mock.calls[0][0].session_id;
  expect(first).toBeTruthy();
  expect(insert.mock.calls.map(([r]) => r.session_id)).toEqual([first, first, first, first]);
  setCookieConsent("rejected");
  await trackPage("/", "view");
  expect(insert).toHaveBeenCalledTimes(4);
  setCookieConsent("accepted");
  await trackPage("/", "view");
  expect(insert.mock.calls[4][0].session_id).not.toBe(first);
});
it("zapisuje odsłonę z UUID na lokalnym HTTP bez randomUUID, dopiero po zgodzie", async () => {
  const getRandomValues = crypto.getRandomValues.bind(crypto);
  vi.stubGlobal("crypto", { getRandomValues });
  try {
    insert.mockClear();
    setCookieConsent("rejected");
    await trackPage("/cookies", "view");
    expect(insert).not.toHaveBeenCalled();
    setCookieConsent("v2:100");
    await trackPage("/cookies", "view");
    expect(insert).toHaveBeenCalledWith({
      page: "/cookies",
      event_type: "view",
      session_id: expect.stringMatching(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/),
    });
  } finally {
    vi.unstubAllGlobals();
    setCookieConsent("rejected");
  }
});
