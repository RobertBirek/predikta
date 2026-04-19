export type LoginProfileState = {
  account_status?: string | null;
  deleted_at?: string | null;
};

export function isProfileAllowedToLogin(profile: LoginProfileState | null | undefined): boolean {
  return Boolean(profile) && !profile?.deleted_at && profile?.account_status === 'active';
}