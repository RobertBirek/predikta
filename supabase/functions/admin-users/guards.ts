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
