import { supabase } from '@/integrations/supabase/client';

export type UserAccountStatus = 'active' | 'inactive' | 'suspended' | 'invited' | 'deleted';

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

async function extractFunctionErrorPayload(error: unknown): Promise<{ code?: string; error?: string; message?: string } | null> {
  const err = error as { context?: { json?: () => Promise<unknown>; text?: () => Promise<string> }; message?: string };
  const context = err?.context;
  if (!context) return null;

  if (typeof context.json === 'function') {
    try {
      const payload = await context.json();
      if (payload && typeof payload === 'object') {
        return payload as { code?: string; error?: string; message?: string };
      }
    } catch {
      // ignore
    }
  }

  if (typeof context.text === 'function') {
    try {
      const text = await context.text();
      if (!text) return null;
      const payload = JSON.parse(text) as { code?: string; error?: string; message?: string };
      return payload;
    } catch {
      // ignore
    }
  }

  return null;
}

async function callAdminUsers(action: string, params: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke('admin-users', {
    body: { action, ...params },
  });

  if (error) {
    const payload = await extractFunctionErrorPayload(error);
    const message =
      payload?.error ||
      payload?.message ||
      (error as { message?: string })?.message ||
      'Nie udalo sie wykonac operacji administracyjnej';

    const wrappedError = new Error(message);
    if (payload?.code) {
      (wrappedError as Error & { code?: string }).code = payload.code;
    }
    throw wrappedError;
  }

  if (data?.error) {
    const wrappedError = new Error(data.error);
    if (data?.code) {
      (wrappedError as Error & { code?: string }).code = data.code as string;
    }
    throw wrappedError;
  }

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
  changeUserStatus: (user_id: string, status: UserAccountStatus) =>
    callAdminUsers('change_user_status', { user_id, status }),
  deactivateUser: (user_id: string) => callAdminUsers('change_user_status', { user_id, status: 'inactive' }),
  activateUser: (user_id: string) => callAdminUsers('change_user_status', { user_id, status: 'active' }),
  suspendUser: (user_id: string) => callAdminUsers('change_user_status', { user_id, status: 'suspended' }),
  softDeleteUser: (user_id: string) => callAdminUsers('change_user_status', { user_id, status: 'deleted' }),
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
