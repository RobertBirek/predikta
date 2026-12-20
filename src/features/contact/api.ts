import { supabase } from "@/integrations/supabase/client";
import { requestAuthApi } from "@/lib/authApi";

export async function submitContactForm(data: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  await requestAuthApi("contact", data);
}

export type ContactSubmission = {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  is_read: boolean;
  auto_reply_sent: boolean;
  created_at: string;
};

export async function fetchSubmissions(): Promise<ContactSubmission[]> {
  const { data, error } = await supabase
    .from("contact_submissions")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as ContactSubmission[];
}

export async function markAsRead(id: string): Promise<void> {
  const { data, error } = await supabase.from("contact_submissions")
    .update({ is_read: true }).eq("id", id).select("id,is_read");
  if (error) throw error;
  if (data?.length !== 1 || data[0].id !== id || !data[0].is_read)
    throw new Error("Nie potwierdzono zmiany zgłoszenia.");
}

export type AutoReplyTemplate = { subject: string; body: string; is_active: boolean };

export async function fetchAutoReplyTemplate(): Promise<AutoReplyTemplate | null> {
  const { data } = await supabase.from("auto_reply_templates").select("*").eq("id", true).single();
  return data as unknown as AutoReplyTemplate | null;
}

export async function saveAutoReplyTemplate(template: {
  subject: string;
  body: string;
  is_active: boolean;
}): Promise<void> {
  await supabase.from("auto_reply_templates").upsert({ id: true, ...template });
}
