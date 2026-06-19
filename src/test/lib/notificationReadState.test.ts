import { describe, expect, it } from 'vitest';
import { buildNotificationReadUpdate } from '@/lib/notificationReadState';

describe('buildNotificationReadUpdate', () => {
  it('sets is_read and read_at', () => {
    const update = buildNotificationReadUpdate('2026-06-19T12:34:56.000Z');

    expect(update).toEqual({
      is_read: true,
      read_at: '2026-06-19T12:34:56.000Z',
    });
  });
});
