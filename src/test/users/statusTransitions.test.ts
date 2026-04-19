import { describe, expect, it } from "vitest";

import type { EffectiveStatus } from "../../../supabase/functions/admin-users/guards";
import { isStatusTransitionAllowed } from "../../../supabase/functions/admin-users/guards";

const legalTransitions: Array<[EffectiveStatus, EffectiveStatus]> = [
  ["invited", "active"],
  ["active", "inactive"],
  ["active", "suspended"],
  ["active", "deleted"],
  ["inactive", "active"],
  ["inactive", "suspended"],
  ["inactive", "deleted"],
  ["suspended", "active"],
  ["suspended", "deleted"],
];

const illegalTransitions: Array<[EffectiveStatus, EffectiveStatus]> = [
  ["invited", "suspended"],
  ["invited", "deleted"],
  ["deleted", "active"],
  ["suspended", "inactive"],
];

describe("User status transitions", () => {
  it("T-18: akceptuje wszystkie legalne przejścia statusów", () => {
    for (const [fromStatus, toStatus] of legalTransitions) {
      expect(
        isStatusTransitionAllowed(fromStatus, toStatus),
        `Transition ${fromStatus} -> ${toStatus} should be allowed`,
      ).toBe(true);
    }
  });

  it("T-18: odrzuca wszystkie nielegalne przejścia statusów", () => {
    for (const [fromStatus, toStatus] of illegalTransitions) {
      expect(
        isStatusTransitionAllowed(fromStatus, toStatus),
        `Transition ${fromStatus} -> ${toStatus} should be rejected`,
      ).toBe(false);
    }
  });

  it("T-18: odrzuca przejście do tego samego statusu", () => {
    expect(isStatusTransitionAllowed("active", "active")).toBe(false);
    expect(isStatusTransitionAllowed("deleted", "deleted")).toBe(false);
  });
});
