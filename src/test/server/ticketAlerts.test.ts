import { describe, expect, it } from "vitest";
import { bestMatch } from "../../../server/domains/draws/ticket-alerts";

const ticket = {
  id: "ticket",
  user_id: "user",
  main_numbers: [1, 2, 3, 4, 5],
  special_numbers: [2, 7],
  notify_min_hits: 2,
  created_at: "2026-09-10T09:00:00Z",
  notify_from: "2026-09-11T09:00:00Z",
};
const draw = {
  draw_system_id: 42,
  draw_date: "2026-09-11T10:00:00Z",
  main_numbers: [1, 2, 7, 8, 9],
  special_numbers: [3, 7],
};
describe("Trafienia w powiadomieniach", () => {
  it("rozdziela pule i przy remisie uwzględnia dodatkowe", () => {
    expect(bestMatch(ticket, [draw, { ...draw, draw_system_id: 43, special_numbers: [2, 7] }])).toEqual({
      main: 2,
      extra: 2,
      number: 43,
    });
    expect(bestMatch({ ...ticket, notify_min_hits: 3 }, [draw])).toBeNull();
  });
  it("liczy tylko wyniki po zapisie i po ostatniej zmianie progu", () => {
    expect(bestMatch(ticket, [{ ...draw, draw_date: "2026-09-11T11:00:00+02:00" }])).toBeNull();
    expect(bestMatch({ ...ticket, created_at: draw.draw_date }, [draw])).toBeNull();
    expect(bestMatch({ ...ticket, notify_min_hits: 0 }, [draw])).toBeNull();
    expect(bestMatch({ ...ticket, notify_from: "" }, [draw])).toBeNull();
  });
  it("pomija niepotwierdzone liczby, dopuszcza opóźnienie progów", () => {
    for (const reason of ["identity", "historical"])
      expect(bestMatch(ticket, [{ ...draw, draw_result_reviews: { reason } }])).toBeNull();
    expect(bestMatch(ticket, [{ ...draw, draw_result_reviews: { reason: "tiers" } }])?.main).toBe(2);
  });
});
