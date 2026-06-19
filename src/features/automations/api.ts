import { supabase } from '@/integrations/supabase/client';

export type WebhookAutomation = {
  id: string;
  name: string;
  event: string;
  target_url: string;
  headers: Record<string, string>;
  is_active: boolean;
};

export type AutomationLog = {
  id: string;
  automation_id: string;
  event: string;
  payload: Record<string, unknown>;
  response_status: number | null;
  response_body: string | null;
  success: boolean;
  created_at: string;
};

const _EVENTS = [
  'contact_submission',
  'newsletter_subscribe',
  'blog_published',
  'review_submitted',
  'form_submitted',
] as const;
export type AutomationEvent = typeof _EVENTS[number];
export const AUTOMATION_EVENTS: { value: AutomationEvent; label: string }[] = [
  { value: 'contact_submission', label: 'Nowe zgłoszenie kontaktowe' },
  { value: 'newsletter_subscribe', label: 'Nowy subskrybent newslettera' },
  { value: 'blog_published', label: 'Opublikowanie wpisu blogowego' },
  { value: 'review_submitted', label: 'Dodanie opinii' },
  { value: 'form_submitted', label: 'Wysłanie formularza niestandardowego' },
];

export async function fetchAutomations() {
  const { data, error } = await supabase.from('webhook_automations').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function createAutomation(a: Pick<WebhookAutomation, 'name' | 'event' | 'target_url'>) {
  const { error } = await supabase.from('webhook_automations').insert(a);
  if (error) throw error;
}

export async function deleteAutomation(id: string) {
  const { error } = await supabase.from('webhook_automations').delete().eq('id', id);
  if (error) throw error;
}

export async function fetchLogs(automationId: string) {
  const { data, error } = await supabase.from('webhook_automation_logs').select('*').eq('automation_id', automationId).order('created_at', { ascending: false }).limit(20);
  if (error) throw error;
  return data ?? [];
}
