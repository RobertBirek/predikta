import { supabase } from '@/integrations/supabase/client';

export type AuditAction =
  | 'user.login'
  | 'user.logout'
  | 'profile.updated';

export async function logAuditEvent(params: {
  action: AuditAction;
  entityType?: string;
  entityId?: string;
  details?: Record<string, unknown>;
}) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const { error } = await supabase.rpc('log_audit_event' as never, {
    _action: params.action,
    _entity_type: params.entityType ?? null,
    _entity_id: params.entityId ?? null,
    _details: params.details ?? {},
    _ip_address: null,
  } as never);

  if (error) {
    throw error;
  }
}
