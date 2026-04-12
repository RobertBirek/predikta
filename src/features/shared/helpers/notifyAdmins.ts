import { supabase } from '@/integrations/supabase/client';
import { createNotification } from '@/lib/notifications';

/**
 * Notify all admin/super_admin users about a critical settings change.
 * Best-effort — never throws.
 */
export async function notifyAdmins(params: {
  title: string;
  message?: string;
  type?: 'info' | 'success' | 'warning' | 'error';
  link?: string;
  excludeUserId?: string;
}) {
  try {
    const { data: adminRoles } = await supabase
      .from('user_roles')
      .select('user_id')
      .in('role', ['admin', 'super_admin']);

    if (!adminRoles?.length) return;

    const uniqueIds = [...new Set(adminRoles.map((r) => r.user_id))];
    const targets = params.excludeUserId
      ? uniqueIds.filter((id) => id !== params.excludeUserId)
      : uniqueIds;

    await Promise.allSettled(
      targets.map((userId) =>
        createNotification({
          userId,
          title: params.title,
          message: params.message,
          type: params.type ?? 'warning',
          link: params.link,
        })
      )
    );
  } catch {
    // Best-effort — don't break the main flow.
  }
}
