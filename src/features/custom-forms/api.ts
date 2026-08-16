import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export type CustomFormField = {
  name: string;
  label: string;
  type: "text" | "email" | "textarea" | "select" | "checkbox";
  required: boolean;
  options?: string[];
};

export type CustomForm = {
  id: string;
  name: string;
  slug: string;
  fields: CustomFormField[];
  submit_button_text: string;
  success_message: string;
  notification_email: string;
  webhook_url: string;
  is_active: boolean;
};

export type FormSubmission = {
  id: string;
  form_id: string;
  data: Record<string, unknown>;
  created_at: string;
};

export async function fetchForms() {
  const { data, error } = await supabase.from("custom_forms").select("*").order("name");
  if (error) throw error;
  return data ?? [];
}

export async function fetchFormBySlug(slug: string) {
  const { data, error } = await supabase.from("custom_forms").select("*").eq("slug", slug).single();
  if (error) throw error;
  return data;
}

export async function saveForm(id: string, updates: Partial<CustomForm>) {
  const { error } = await supabase.from("custom_forms").update(updates).eq("id", id);
  if (error) throw error;
}

export async function createForm(form: Pick<CustomForm, "name" | "slug">) {
  const { error } = await supabase.from("custom_forms").insert(form);
  if (error) throw error;
}

export async function deleteForm(id: string) {
  const { error } = await supabase.from("custom_forms").delete().eq("id", id);
  if (error) throw error;
}

export async function submitForm(formId: string, data: Record<string, unknown>) {
  const { error } = await supabase
    .from("custom_form_submissions")
    .insert({ form_id: formId, data: data as unknown as Json });
  if (error) throw error;
}

export async function fetchFormSubmissions(formId: string) {
  const { data, error } = await supabase
    .from("custom_form_submissions")
    .select("*")
    .eq("form_id", formId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}
