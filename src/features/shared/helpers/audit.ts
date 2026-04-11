import { logAuditEvent, type AuditAction } from '@/lib/auditLog';

export async function auditSafe(action: AuditAction, params?: { entityType?: string; entityId?: string; details?: Record<string, unknown> }) {
  try {
    await logAuditEvent({
      action,
      entityType: params?.entityType,
      entityId: params?.entityId,
      details: params?.details,
    });
  } catch {
    // Nie blokujemy UX, jeśli log audytu nie powiedzie się.
  }
}
