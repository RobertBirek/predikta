import { supabase } from "@/integrations/supabase/client";

export async function submitContactForm(data: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const { error } = await supabase.from("contact_submissions").insert(data);
  if (error) throw error;

  const { data: template } = await supabase.from("auto_reply_templates").select("*").eq("id", true).single();
  if (template?.is_active) {
    await supabase.functions
      .invoke("send-email", {
        body: {
          to: data.email,
          subject: template.subject,
          html: `<p>${data.name},</p><p>${template.body}</p>`,
        },
      })
      .catch(() => {});
    await supabase.from("contact_submissions").update({ auto_reply_sent: true }).eq("email", data.email).maybeSingle();
  }

  await supabase
    .from("admin_notifications")
    .insert({
      type: "info",
      title: "Nowe zgłoszenie kontaktowe",
      message: `Od: ${data.name} (${data.email}) - ${data.subject}`,
      link: "/admin/contact-submissions",
    })
    .maybeSingle();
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
  await supabase.from("contact_submissions").update({ is_read: true }).eq("id", id);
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
