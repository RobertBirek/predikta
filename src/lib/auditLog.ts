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
  | 'settings.updated'
  | 'branding.updated'
  | 'profile.updated';

export async function logAuditEvent(params: {
  action: AuditAction;
  entityType?: string;
  entityId?: string;
  details?: Record<string, any>;
}) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  await supabase.from('audit_logs').insert({
    user_id: user.id,
    action: params.action,
    entity_type: params.entityType ?? null,
    entity_id: params.entityId ?? null,
    details: params.details ?? {},
  });
}
