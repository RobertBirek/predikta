import { supabase } from '@/integrations/supabase/client';

export type AnnouncementBarData = {
  enabled: boolean;
  text: string;
  link_url: string;
  link_text: string;
  background_color: string;
  text_color: string;
};

export async function fetchAnnouncementBar() {
  const { data, error } = await supabase.from('announcement_bar').select('*').eq('id', true).single();
  if (error) return { enabled: false, text: '', link_url: '', link_text: 'Dowiedz się więcej', background_color: '#3b82f6', text_color: '#ffffff' };
  return { enabled: data.enabled, text: data.text, link_url: data.link_url, link_text: data.link_text, background_color: data.background_color, text_color: data.text_color };
}

export async function saveAnnouncementBar(settings: AnnouncementBarData) {
  const { error } = await supabase.from('announcement_bar').upsert({ id: true, ...settings });
  if (error) throw error;
}
