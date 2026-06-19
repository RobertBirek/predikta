export interface NotificationReadUpdate {
  is_read: true;
  read_at: string;
}

export function buildNotificationReadUpdate(readAt = new Date().toISOString()): NotificationReadUpdate {
  return {
    is_read: true,
    read_at: readAt,
  };
}
