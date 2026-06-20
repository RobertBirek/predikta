import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { sanitizeOwnProfileResult } from '@/lib/rlsReadGuards';

export type Profile = {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  avatar_url: string;
  phone: string;
  address: string;
  address_line_1: string;
  address_line_2: string;
  city: string;
  postal_code: string;
  country: string;
  company_name: string;
  tax_id: string;
  billing_address: string;
  billing_city: string;
  billing_postal_code: string;
  billing_country: string;
  theme_preference: 'light' | 'dark' | 'system';
  locale: 'pl' | 'en';
  account_status: 'active' | 'inactive' | 'suspended' | 'invited';
  onboarding_completed: boolean;
  last_login_at: string | null;
};

export function useProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .single();

    const ownProfile = sanitizeOwnProfileResult(user.id, data as unknown as Profile | null);
    if (ownProfile) setProfile(ownProfile);
    else setProfile(null);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const updateProfile = async (updates: Partial<Omit<Profile, 'id' | 'user_id' | 'last_login_at'>>) => {
    if (!user) return;
    const { error } = await supabase
      .from('profiles')
      .update(updates as never)
      .eq('user_id', user.id);
    if (!error) await fetchProfile();
    return { error };
  };

  return { profile, loading, updateProfile, refetch: fetchProfile };
}
