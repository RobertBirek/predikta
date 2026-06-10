import { useContext } from 'react';
import { SeoContext } from './SeoContext';

export function useSeo() {
  return useContext(SeoContext);
}
