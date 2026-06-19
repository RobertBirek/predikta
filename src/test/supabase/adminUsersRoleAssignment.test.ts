import { describe, expect, it } from 'vitest';

import { buildUserRoleAssignmentRow } from '../../../supabase/functions/admin-users/roleAssignments';

describe('buildUserRoleAssignmentRow', () => {
  it('includes the actor and assignment timestamp', () => {
    expect(buildUserRoleAssignmentRow({
      userId: 'user-1',
      role: 'admin',
      actorUserId: 'actor-1',
      assignedAt: '2026-06-19T22:00:00.000Z',
    })).toEqual({
      user_id: 'user-1',
      role: 'admin',
      assigned_by: 'actor-1',
      assigned_at: '2026-06-19T22:00:00.000Z',
    });
  });
});
