export type ProfileStatus = "active" | "inactive" | "suspended" | "invited";
export type EffectiveStatus = ProfileStatus | "deleted";

export const LEGAL_STATUS_TRANSITIONS: Record<EffectiveStatus, EffectiveStatus[]> = {
  invited: ["active"],
  active: ["inactive", "suspended", "deleted"],
  inactive: ["active", "suspended", "deleted"],
  suspended: ["active", "deleted"],
  deleted: [],
};

export function isStatusTransitionAllowed(fromStatus: EffectiveStatus, toStatus: EffectiveStatus): boolean {
  if (fromStatus === toStatus) {
    return false;
  }

  const allowedTargets = LEGAL_STATUS_TRANSITIONS[fromStatus] ?? [];
  return allowedTargets.includes(toStatus);
}

export function isSelfAdminRoleDowngradeBlocked(input: {
  actorUserId: string;
  targetUserId: string;
  nextRole: string | null | undefined;
}): boolean {
  return input.actorUserId === input.targetUserId && input.nextRole === "user";
}

/**
 * Role hierarchy guard. An actor who is not super_admin must never be able
 * to mutate (status / role / groups / password) an account that holds the
 * super_admin role — otherwise an admin could neutralize or take over a
 * higher-privileged account (e.g. by resetting its password). super_admin
 * actors remain free to act (the last-super_admin trigger still applies).
 */
export function isPrivilegedTargetMutationBlocked(input: {
  actorIsSuperAdmin: boolean;
  targetIsSuperAdmin: boolean;
}): boolean {
  return !input.actorIsSuperAdmin && input.targetIsSuperAdmin;
}
