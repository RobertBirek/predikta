import { createContext } from 'react';
import type { SeoSettings } from './types';

type SeoContextValue = {
  settings: SeoSettings[];
};

export const SeoContext = createContext<SeoContextValue>({ settings: [] });
