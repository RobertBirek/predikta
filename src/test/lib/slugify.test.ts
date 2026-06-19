import { describe, expect, it } from 'vitest';
import { slugify } from '@/lib/slugify';

describe('slugify', () => {
  it('normalizes text into a URL-safe slug', () => {
    expect(slugify(' Nowa  Grupa! ')).toBe('nowa-grupa');
  });
});
