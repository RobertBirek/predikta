import { createNotification } from '@/lib/notifications';

export async function notifySafe(params: {
  userId: string;
  title: string;
  message?: string;
  type?: 'info' | 'success' | 'warning' | 'error';
  link?: string;
}) {
  try {
    await createNotification(params);
  } catch {
    // Powiadomienia są best-effort i nie powinny przerywać głównego flow.
  }
}
