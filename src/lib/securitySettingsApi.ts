import { supabase } from '@/integrations/supabase/client';

export const MASKED_SECRET_VALUE = '********';

export type MaskedSmtpSettings = {
  id: string;
  host: string | null;
  port: number | null;
  username: string | null;
  encryption_type: string | null;
  sender_name: string | null;
  sender_email: string | null;
  is_active: boolean;
  created_at: string | null;
  updated_at: string | null;
  password_display: string;
};

export type WebhookSafe = {
  id: string;
  name: string;
  url: string;
  events: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

function normalizeWebhookEvents(events: unknown): string[] {
  if (!Array.isArray(events)) {
    return [];
  }

  return events.filter((event): event is string => typeof event === 'string');
}

export function sanitizeSmtpSettingsRow(row: Record<string, unknown>): MaskedSmtpSettings {
  return {
    id: String(row.id ?? ''),
    host: (row.host as string | null | undefined) ?? null,
    port: (row.port as number | null | undefined) ?? null,
    username: (row.username as string | null | undefined) ?? null,
    encryption_type: (row.encryption_type as string | null | undefined) ?? null,
    sender_name: (row.sender_name as string | null | undefined) ?? null,
    sender_email: (row.sender_email as string | null | undefined) ?? null,
    is_active: Boolean(row.is_active),
    created_at: (row.created_at as string | null | undefined) ?? null,
    updated_at: (row.updated_at as string | null | undefined) ?? null,
    password_display: MASKED_SECRET_VALUE,
  };
}

export function sanitizeWebhookRow(row: Record<string, unknown>): WebhookSafe {
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    url: String(row.url ?? ''),
    events: normalizeWebhookEvents(row.events),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  };
}

export async function getMaskedSmtpSettings(): Promise<MaskedSmtpSettings | null> {
  const { data, error } = await supabase
    .from('smtp_settings_safe')
    .select('*')
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  return sanitizeSmtpSettingsRow(data as Record<string, unknown>);
}

export async function listWebhooks(): Promise<WebhookSafe[]> {
  const { data, error } = await supabase
    .from('webhooks')
    .select('id, name, url, events, is_active, created_at, updated_at')
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => sanitizeWebhookRow(row as Record<string, unknown>));
}

export async function getWebhook(webhookId: string): Promise<WebhookSafe | null> {
  const { data, error } = await supabase
    .from('webhooks')
    .select('id, name, url, events, is_active, created_at, updated_at')
    .eq('id', webhookId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  return sanitizeWebhookRow(data as Record<string, unknown>);
}
