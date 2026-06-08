import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

/**
 * Sprawdza, czy flaga funkcji jest aktywna dla bieżącego użytkownika.
 * Ewaluacja po stronie bazy (RPC is_feature_enabled, SECURITY DEFINER) — uwzględnia
 * rollout procentowy oraz targetowanie po rolach/grupach. Bezpieczny fallback: false.
 */
export function useFeatureFlag(flagKey: string) {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    (async () => {
      setLoading(true);
      const { data } = (await supabase.rpc('is_feature_enabled' as never, {
        _flag_key: flagKey,
      } as never)) as unknown as { data: boolean | null };

      if (active) {
        setEnabled(Boolean(data));
        setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [flagKey]);

  return { enabled, loading };
}
