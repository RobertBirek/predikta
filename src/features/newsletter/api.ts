import { supabase } from "@/integrations/supabase/client";
import { requestAuthApi } from "@/lib/authApi";

export async function subscribeToNewsletter(email: string): Promise<void> {
  await requestAuthApi("newsletter", { email });
}

export async function confirmSubscription(token: string): Promise<void> {
  await requestAuthApi("newsletter/confirm", { token });
}

export async function fetchSubscribers(): Promise<
  { id: string; email: string; is_active: boolean; is_confirmed: boolean; created_at: string }[]
> {
  const { data, error } = await supabase
    .from("newsletter_subscribers")
    .select("id,email,is_active,is_confirmed,created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function toggleSubscriber(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase
    .from("newsletter_subscribers")
    .update({ is_active: isActive })
    .eq("id", id)
    .eq("is_confirmed", true)
    .select("id")
    .single();
  if (error) throw error;
}
