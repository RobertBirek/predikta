import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { evidence } from "../../../server/domains/draws/review-evidence";
import { compareReview, decideReview } from "../../../server/domains/draws/reviews";
import { questionText, summarizePeriod } from "../../../server/domains/draws/reports";
const id = "00000000-0000-4000-8000-000000000001";
function fixture(k: string) {
  const [key, no] = k.split(":");
  const [date, , nums] = evidence[k];
  return {
    reason: "historical",
    draw_results: {
      id,
      game_id: "test",
      draw_date: date,
      draw_system_id: Number(no),
      main_numbers: nums.split(" ").map(Number),
      special_numbers: [],
      draw_games: { name: key, key },
    },
  };
}
const ready = fixture("keno:787955");
const body = { id, confirmed: true, decision: "approve", previous: null, version: compareReview(ready).version };
function db(row = ready, previous: string | null = null, code?: string) {
  const insert = vi.fn().mockResolvedValue({ error: code ? { code } : null });
  const client = {
    from(table: string) {
      const q = {
        select: () => q,
        eq: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({
          data: table === "draw_result_reviews" ? row : previous ? { id: previous, details: {} } : null,
          error: null,
        }),
        insert: table === "audit_logs" ? insert : undefined,
      };
      return q;
    },
  };
  return { client: client as unknown as SupabaseClient, insert };
}
describe("Kontrola zgłoszeń", () => {
  it("wiąże każdą propozycję z dniem, grą i zestawem", () => {
    const cases = Object.keys(evidence).map((k) => compareReview(fixture(k)));
    expect(cases).toHaveLength(293);
    const short = cases.filter((r) => r.key === "keno" && r.main.length === 19);
    expect(short).toHaveLength(13);
    for (const row of short) {
      expect(row.evidence?.api).toEqual(row.evidence?.archive);
      expect(row.evidence?.api).toHaveLength(20);
      expect(row.evidence?.api.filter((n) => !row.main.includes(n))).toHaveLength(1);
      expect(row.eligible).toBe(false);
    }
    expect(cases.filter((r) => r.eligible)).toHaveLength(82);
    expect(cases.filter((r) => r.key === "mini_lotto").every((r) => !r.eligible)).toBe(true);
    const changed = fixture("keno:787955");
    changed.draw_results.main_numbers[0] = 1;
    expect(compareReview(changed)).toMatchObject({ eligible: false, evidence: null });
  });
  it("decyzja zapisuje w audycie obie wersje z serwera, bez modyfikacji wyniku", async () => {
    const { client, insert } = db();
    await decideReview(client, "u", { ...body, after: [99] });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "u",
        details: expect.objectContaining({
          before: ready.draw_results.main_numbers,
          after: compareReview(ready).evidence?.archive,
        }),
      }),
    );
  });
  it("odrzuca nieaktualną i równoległą decyzję, niezatwierdzone dane i pojedyncze źródło", async () => {
    const weak = fixture("keno:200");
    await expect(
      decideReview(db(weak).client, "u", { ...body, version: compareReview(weak).version }),
    ).rejects.toMatchObject({ code: "insufficient_evidence" });
    for (const { client } of [db(ready, "changed"), db(ready, null, "23505")])
      await expect(decideReview(client, "u", body)).rejects.toMatchObject({ status: 409 });
    await expect(decideReview(db().client, "u", { ...body, confirmed: false })).rejects.toMatchObject({ status: 400 });
    await expect(decideReview(db().client, "u", { ...body, version: "stara" })).rejects.toMatchObject({ status: 409 });
  });
});
it("raport pomija błędne i weryfikowane liczby, rozróżnia brak od ostatniego trafienia", () => {
  const row = {
    main_numbers: [1, 2, 3, 4, 5, 6],
    special_numbers: [],
    draw_date: "2026-01-02",
    draw_result_reviews: null,
  };
  const r = summarizePeriod(
    [
      row,
      { ...row, draw_result_reviews: { reason: "identity" } },
      { ...row, main_numbers: [] },
      { ...row, draw_date: "2026-01-01", main_numbers: [1, 2, 3, 4, 6, 7], draw_result_reviews: { reason: "tiers" } },
    ],
    "lotto",
    49,
  );
  expect(r).toMatchObject({ skipped: 2, total: 2, last: row.draw_date, first: "2026-01-01" });
  expect(r.counts[0]).toMatchObject({ count: 2, ago: 0 });
  expect(r.counts[6].ago).toBe(1);
  expect(r.counts[7].ago).toBeNull();
});
it("nie wysyła pytań bez zgody ani próśb o typowanie", () => {
  expect(() => questionText({ question: "jak często?" })).toThrow();
  expect(() => questionText({ consent_given: true, question: "Wytypuj liczby" })).toThrow();
  expect(questionText({ consent_given: true, question: "  Co oznacza odstęp? " })).toBe("Co oznacza odstęp?");
});
