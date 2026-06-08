import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export type ActiveAnnouncement = {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'critical';
  created_at: string;
};

/**
 * Aktywne ogłoszenia broadcast dla bieżącego użytkownika (RPC list_active_announcements,
 * SECURITY DEFINER — uwzględnia targetowanie, okno czasowe i zamknięcia). Pozwala zamknąć
 * (dismiss) ogłoszenie zapisując wpis w announcement_dismissals.
 */
export function useActiveAnnouncements() {
  const { user } = useAuth();
  const [announcements, setAnnouncements] = useState<ActiveAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAnnouncements = useCallback(async () => {
    if (!user) {
      setAnnouncements([]);
      setLoading(false);
      return;
    }
    const { data } = (await supabase.rpc('list_active_announcements' as never, {} as never)) as unknown as {
      data: ActiveAnnouncement[] | null;
    };
    setAnnouncements(data ?? []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void fetchAnnouncements();
  }, [fetchAnnouncements]);

  const dismiss = useCallback(async (announcementId: string) => {
    if (!user) return;
    // optymistycznie usuń z widoku
    setAnnouncements((prev) => prev.filter((a) => a.id !== announcementId));
    await supabase
      .from('announcement_dismissals' as never)
      .insert({ announcement_id: announcementId, user_id: user.id } as never);
  }, [user]);

  return { announcements, loading, dismiss, refetch: fetchAnnouncements };
}
