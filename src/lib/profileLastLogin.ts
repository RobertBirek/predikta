import { supabase } from '@/integrations/supabase/client';

export async function markProfileLastLogin() {
  const { error } = await supabase.rpc('mark_profile_last_login' as never);
  if (error) {
    throw error;
  }
}
