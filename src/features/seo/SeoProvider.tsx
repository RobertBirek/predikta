import { useEffect, useState, type ReactNode } from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { supabase } from '@/integrations/supabase/client';
import { SeoContext } from './SeoContext';
import type { SeoSettings } from './types';

export function SeoProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<SeoSettings[]>([]);

  useEffect(() => {
    supabase.from('seo_settings').select('*').then(({ data }) => {
      if (data) setSettings(data as SeoSettings[]);
    });
  }, []);

  return (
    <HelmetProvider>
      <SeoContext.Provider value={{ settings }}>
        {children}
      </SeoContext.Provider>
    </HelmetProvider>
  );
}
