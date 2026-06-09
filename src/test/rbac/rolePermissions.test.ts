import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { auditSafe } from "@/features/shared/helpers/audit";
import { logAuditEvent } from "@/lib/auditLog";
import {
  isPrivilegedTargetMutationBlocked,
  isSelfAdminRoleDowngradeBlocked,
} from "../../../supabase/functions/admin-users/guards";

const mockGetUser = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: (...args: unknown[]) => mockGetUser(...args),
    },
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

describe("Role permissions security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("T-12: self-lockout prevention blokuje odebranie sobie roli administracyjnej", () => {
    expect(
      isSelfAdminRoleDowngradeBlocked({
        actorUserId: "user-1",
        targetUserId: "user-1",
        nextRole: "user",
      }),
    ).toBe(true);

    expect(
      isSelfAdminRoleDowngradeBlocked({
        actorUserId: "user-1",
        targetUserId: "user-2",
        nextRole: "user",
      }),
    ).toBe(false);
  });

  it("T-12b: admin nie może modyfikować konta super_admina (eskalacja ról)", () => {
    // Non-super_admin actor acting on a super_admin target -> blocked.
    expect(
      isPrivilegedTargetMutationBlocked({ actorIsSuperAdmin: false, targetIsSuperAdmin: true }),
    ).toBe(true);

    // super_admin actor may act on a super_admin target (last-super_admin trigger still guards).
    expect(
      isPrivilegedTargetMutationBlocked({ actorIsSuperAdmin: true, targetIsSuperAdmin: true }),
    ).toBe(false);

    // Admin acting on a non-super_admin target is allowed.
    expect(
      isPrivilegedTargetMutationBlocked({ actorIsSuperAdmin: false, targetIsSuperAdmin: false }),
    ).toBe(false);
  });

  it("T-13: logAuditEvent wysyła poprawny payload dla user.logout", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "actor-1" } },
    });
    mockRpc.mockResolvedValue({ error: null });

    await logAuditEvent({
      action: "user.logout",
      entityType: "user",
      entityId: "actor-1",
      details: { source: "manual" },
    });

    expect(mockRpc).toHaveBeenCalledWith("log_audit_event", {
      _action: "user.logout",
      _entity_type: "user",
      _entity_id: "actor-1",
      _details: { source: "manual" },
      _ip_address: null,
    });
  });

  it("T-13: auditSafe nie rzuca wyjątku gdy logAuditEvent kończy się błędem", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "actor-1" } },
    });
    mockRpc.mockResolvedValue({ error: { message: "rpc_failed" } });

    await expect(
      auditSafe("user.logout", {
        entityType: "user",
        entityId: "actor-1",
        details: { source: "manual" },
      }),
    ).resolves.toBeUndefined();
  });

  it("T-13: logAuditEvent nic nie zapisuje gdy brak zalogowanego użytkownika", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
    });
    mockRpc.mockResolvedValue({ error: null });

    await logAuditEvent({
      action: "user.logout",
      entityType: "user",
      entityId: "actor-1",
      details: { source: "manual" },
    });

    expect(mockRpc).not.toHaveBeenCalled();
  });
});
