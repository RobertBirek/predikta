import { supabase } from '@/integrations/supabase/client';

export type RedirectRule = {
  id: string;
  source_path: string;
  target_url: string;
  status_code: number;
  is_active: boolean;
};

export async function fetchRedirects() {
  const { data, error } = await supabase.from('redirect_rules').select('*').order('source_path');
  if (error) throw error;
  return data ?? [];
}

export async function saveRedirect(id: string, updates: Partial<RedirectRule>) {
  const { error } = await supabase.from('redirect_rules').update(updates).eq('id', id);
  if (error) throw error;
}

export async function createRedirect(rule: Pick<RedirectRule, 'source_path' | 'target_url'>) {
  const { error } = await supabase.from('redirect_rules').insert(rule);
  if (error) throw error;
}

export async function deleteRedirect(id: string) {
  const { error } = await supabase.from('redirect_rules').delete().eq('id', id);
  if (error) throw error;
}
