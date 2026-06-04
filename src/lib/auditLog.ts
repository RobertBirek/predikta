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
  | 'role.permissions_updated'
  | 'settings.updated'
  | 'branding.updated'
  | 'maintenance.toggled'
  | 'profile.updated'
  | 'webhook.test_dispatched'
  | 'ai_provider.created'
  | 'ai_provider.updated'
  | 'ai_provider.deleted'
  | 'ai_provider.enabled'
  | 'ai_provider.disabled'
  | 'ai_provider.connection_tested'
  | 'ai_provider.models_synced'
  | 'ai_provider.pricing_synced'
  | 'ai_provider.secret_rotated'
  | 'fx_rates.synced'
  | 'ai_model.registered'
  | 'ai_model.updated'
  | 'ai_model.unregistered'
  | 'ai_model.reordered'
  | 'ai_model_usage.synced';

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
