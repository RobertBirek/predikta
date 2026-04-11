import { supabase } from '@/integrations/supabase/client';

export type AdminUser = {
  id: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
  profile: {
    first_name: string;
    last_name: string;
    account_status: string;
    deleted_at: string | null;
    phone: string;
    company_name: string;
    avatar_url: string | null;
  } | null;
  roles: string[];
  groups: { id: string; name: string }[];
};

async function callAdminUsers(action: string, params: Record<string, any> = {}) {
  const { data, error } = await supabase.functions.invoke('admin-users', {
    body: { action, ...params },
  });
  if (error) throw new Error(error.message);
  if (data?.error) throw new Error(data.error);
  return data;
}

export type BulkUserOperationParams = {
  operation: 'activate' | 'deactivate' | 'suspend' | 'update_role' | 'assign_groups';
  user_ids: string[];
  role?: string;
  group_ids?: string[];
};

export type BulkUserOperationResult = {
  success_count: number;
  failure_count: number;
  successful_ids: string[];
  failed_ids: string[];
};

export const adminUsersApi = {
  listUsers: () => callAdminUsers('list_users') as Promise<{ users: AdminUser[] }>,
  createUser: (params: { email: string; password: string; first_name: string; last_name: string; role?: string }) =>
    callAdminUsers('create_user', params),
  inviteUser: (email: string) => callAdminUsers('invite_user', { email }),
  deactivateUser: (user_id: string) => callAdminUsers('deactivate_user', { user_id }),
  activateUser: (user_id: string) => callAdminUsers('activate_user', { user_id }),
  suspendUser: (user_id: string) => callAdminUsers('suspend_user', { user_id }),
  softDeleteUser: (user_id: string) => callAdminUsers('soft_delete_user', { user_id }),
  restoreUser: (user_id: string) => callAdminUsers('restore_user', { user_id }),
  resetUserPassword: (user_id: string, new_password: string) =>
    callAdminUsers('reset_user_password', { user_id, new_password }),
  updateUserRole: (user_id: string, role: string) =>
    callAdminUsers('update_user_role', { user_id, role }),
  assignGroups: (user_id: string, group_ids: string[]) =>
    callAdminUsers('assign_groups', { user_id, group_ids }),
  bulkUserOperation: (params: BulkUserOperationParams) =>
    callAdminUsers('bulk_user_operation', params) as Promise<BulkUserOperationResult>,
};
