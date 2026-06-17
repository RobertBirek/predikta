import { supabase } from '@/integrations/supabase/client';

export type SocialPlatforms = Record<string, string>;

export async function fetchSocialMediaSettings(): Promise<SocialPlatforms> {
  const { data, error } = await supabase
    .from('social_media_settings')
    .select('platforms')
    .limit(1)
    .single();

  if (error) throw error;
  return (data?.platforms ?? {}) as SocialPlatforms;
}

export async function saveSocialMediaSettings(platforms: SocialPlatforms): Promise<void> {
  const { error } = await supabase
    .from('social_media_settings')
    .upsert({ platforms }, { onConflict: 'id' });

  if (error) throw error;
}
