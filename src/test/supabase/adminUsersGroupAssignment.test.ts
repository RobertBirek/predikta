import { describe, expect, it } from 'vitest';

import { buildUserGroupAssignmentRow } from '../../../supabase/functions/admin-users/groupAssignments';

describe('buildUserGroupAssignmentRow', () => {
  it('includes the actor and assignment timestamp', () => {
    expect(buildUserGroupAssignmentRow({
      userId: 'user-1',
      groupId: 'group-1',
      actorUserId: 'actor-1',
      assignedAt: '2026-06-20T00:00:00.000Z',
    })).toEqual({
      user_id: 'user-1',
      group_id: 'group-1',
      assigned_by: 'actor-1',
      assigned_at: '2026-06-20T00:00:00.000Z',
    });
  });
});
