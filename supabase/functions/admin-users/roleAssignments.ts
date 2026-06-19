export type UserRoleAssignmentRow = {
  user_id: string;
  role: string;
  assigned_by: string;
  assigned_at: string;
};

export function buildUserRoleAssignmentRow(input: {
  userId: string;
  role: string;
  actorUserId: string;
  assignedAt?: string;
}): UserRoleAssignmentRow {
  return {
    user_id: input.userId,
    role: input.role,
    assigned_by: input.actorUserId,
    assigned_at: input.assignedAt ?? new Date().toISOString(),
  };
}
