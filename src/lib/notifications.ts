import { supabase } from '@/integrations/supabase/client';

interface CreateNotificationParams {
  userId: string;
  title: string;
  message?: string;
  type?: 'info' | 'success' | 'warning' | 'error';
  link?: string;
}

export async function createNotification({
  userId,
  title,
  message = '',
  type = 'info',
  link,
}: CreateNotificationParams) {
  const { error } = await supabase.from('notifications').insert({
    user_id: userId,
    title,
    message,
    type,
    link: link ?? null,
  });
  if (error) {
    console.error('Failed to create notification:', error.message);
  }
}
