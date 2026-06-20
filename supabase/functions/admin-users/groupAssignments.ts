export type UserGroupAssignmentRow = {
  user_id: string;
  group_id: string;
  assigned_by: string;
  assigned_at: string;
};

export function buildUserGroupAssignmentRow(input: {
  userId: string;
  groupId: string;
  actorUserId: string;
  assignedAt?: string;
}): UserGroupAssignmentRow {
  return {
    user_id: input.userId,
    group_id: input.groupId,
    assigned_by: input.actorUserId,
    assigned_at: input.assignedAt ?? new Date().toISOString(),
  };
}
