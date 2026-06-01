import { describe, expect, it } from 'vitest';

import { isChunkLoadError } from '@/components/ErrorBoundary';

describe('ErrorBoundary chunk error detection', () => {
  it.each([
    'Failed to fetch dynamically imported module: /assets/AdminPage.js',
    'Importing a module script failed.',
    'error loading dynamically imported module',
    'ChunkLoadError: Loading chunk 42 failed',
    'Loading chunk app failed.',
  ])('rozpoznaje błąd ładowania chunków: %s', (message) => {
    expect(isChunkLoadError(new Error(message))).toBe(true);
  });

  it('nie klasyfikuje zwykłego błędu runtime jako problemu z chunkiem', () => {
    expect(isChunkLoadError(new Error('Unexpected runtime failure'))).toBe(false);
  });
});
