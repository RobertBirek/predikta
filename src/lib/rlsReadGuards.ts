export type OwnableRow = {
  user_id?: string | null;
};

export function sanitizeOwnProfileResult<T extends OwnableRow>(
  currentUserId: string,
  profile: T | null | undefined,
): T | null {
  if (!profile) {
    return null;
  }

  return profile.user_id === currentUserId ? profile : null;
}

export function filterOwnNotificationsResult<T extends OwnableRow>(
  currentUserId: string,
  notifications: T[] | null | undefined,
): T[] {
  return (notifications ?? []).filter((row) => row.user_id === currentUserId);
}