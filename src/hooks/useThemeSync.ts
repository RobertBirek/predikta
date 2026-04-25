import { useEffect, useRef } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useTheme } from '@/contexts/ThemeContext';

/**
 * Synchronizes the user's `theme_preference` from the database into the ThemeContext.
 * Runs once per profile load (per user session) to avoid override loops with
 * subsequent in-app theme changes from the header switcher.
 */
export function useThemeSync() {
  const { profile } = useProfile();
  const { theme, setTheme } = useTheme();
  const syncedForUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!profile?.user_id) return;
    if (syncedForUserRef.current === profile.user_id) return;

    const dbTheme = profile.theme_preference;
    if (dbTheme && dbTheme !== theme) {
      setTheme(dbTheme);
    }
    syncedForUserRef.current = profile.user_id;
  }, [profile?.user_id, profile?.theme_preference, theme, setTheme]);
}
