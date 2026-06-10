import { supabase } from '@/integrations/supabase/client';

export async function subscribeToNewsletter(email: string): Promise<void> {
  const confirmationToken = crypto.randomUUID();
  const { error } = await supabase.from('newsletter_subscribers').insert({
    email,
    confirmation_token: confirmationToken,
    is_confirmed: false,
  });
  if (error && error.code === '23505') throw new Error('Ten adres email już jest zapisany');
  if (error) throw error;
  await supabase.from('admin_notifications').insert({
    type: 'info',
    title: 'Nowy subskrybent newslettera',
    message: email,
    link: '/admin/newsletter',
  }).maybeSingle();
}

export async function confirmSubscription(token: string): Promise<void> {
  const { error } = await supabase
    .from('newsletter_subscribers')
    .update({ is_confirmed: true, confirmation_token: '' })
    .eq('confirmation_token', token);
  if (error) throw error;
}

export async function fetchSubscribers(): Promise<{ id: string; email: string; is_active: boolean; is_confirmed: boolean; created_at: string }[]> {
  const { data, error } = await supabase.from('newsletter_subscribers').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function toggleSubscriber(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('newsletter_subscribers').update({ is_active: isActive }).eq('id', id);
  if (error) throw error;
}
