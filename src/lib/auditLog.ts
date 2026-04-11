import { supabase } from '@/integrations/supabase/client';

export type AuditAction =
  | 'user.login'
  | 'user.logout'
  | 'user.created'
  | 'user.invited'
  | 'user.activated'
  | 'user.deactivated'
  | 'user.soft_deleted'
  | 'user.restored'
  | 'user.password_reset'
  | 'user.role_changed'
  | 'user.groups_changed'
  | 'user.bulk_activated'
  | 'user.bulk_deactivated'
  | 'user.bulk_role_changed'
  | 'user.bulk_groups_changed'
  | 'settings.updated'
  | 'branding.updated'
  | 'maintenance.toggled'
  | 'profile.updated';

let cachedIp: string | null = null;

async function getClientIp(): Promise<string | null> {
  if (cachedIp) return cachedIp;
  try {
    const res = await fetch('https://api.ipify.org?format=json');
    const data = await res.json();
    cachedIp = data.ip ?? null;
    return cachedIp;
  } catch {
    return null;
  }
}

export async function logAuditEvent(params: {
  action: AuditAction;
  entityType?: string;
  entityId?: string;
  details?: Record<string, any>;
}) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const ip = await getClientIp();

  await supabase.from('audit_logs').insert({
    user_id: user.id,
    action: params.action,
    entity_type: params.entityType ?? null,
    entity_id: params.entityId ?? null,
    details: params.details ?? {},
    ip_address: ip,
  });
}
