import { supabase } from '@/integrations/supabase/client';

export type ErrorPageData = {
  id: string;
  error_code: string;
  headline: string;
  description: string;
  button_text: string;
  button_link: string;
  background_color: string;
};

export async function fetchErrorPages() {
  const { data, error } = await supabase.from('error_pages').select('*');
  if (error) throw error;
  return data ?? [];
}

export async function saveErrorPage(code: string, updates: Partial<ErrorPageData>) {
  const { error } = await supabase.from('error_pages').update(updates).eq('error_code', code);
  if (error) throw error;
}
