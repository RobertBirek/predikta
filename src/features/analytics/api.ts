import { supabase } from '@/integrations/supabase/client';

export type AnalyticsSettings = {
  gtm_id: string;
  ga_id: string;
};

export async function fetchAnalyticsSettings(): Promise<AnalyticsSettings> {
  const { data, error } = await supabase
    .from('analytics_settings')
    .select('*')
    .eq('id', true)
    .single();

  if (error) return { gtm_id: '', ga_id: '' };
  return { gtm_id: data.gtm_id ?? '', ga_id: data.ga_id ?? '' };
}

export async function saveAnalyticsSettings(settings: AnalyticsSettings): Promise<void> {
  const { error } = await supabase
    .from('analytics_settings')
    .upsert({ id: true, ...settings, updated_at: new Date().toISOString() });

  if (error) throw error;
}
