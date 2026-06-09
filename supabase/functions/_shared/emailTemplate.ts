// Wspólny helper renderowania szablonów e-mail (public.email_templates).
// Używany przez funkcje powiadomień (support-notify, module-notify): ładuje aktywny
// szablon po kodzie i podstawia zmienne {{klucz}}. Zwraca null, gdy szablon nie
// istnieje lub jest nieaktywny — wtedy funkcja wywołująca używa treści fallback inline.

import type { AdminClient } from "./supabaseAdmin.ts";

export type RenderedEmail = { subject: string; text: string; html?: string };

/** Podstawia zmienne {{klucz}} w treści. */
export function applyVars(input: string, vars: Record<string, string>): string {
  return input.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => vars[key] ?? "");
}

export async function renderTemplate(
  admin: AdminClient,
  code: string,
  vars: Record<string, string>,
): Promise<RenderedEmail | null> {
  const { data: tpl } = await admin
    .from("email_templates")
    .select("subject, html_body, plain_text_body, is_active")
    .eq("code", code)
    .maybeSingle();
  if (!tpl || tpl.is_active !== true) return null;

  const subject = applyVars(String(tpl.subject ?? ""), vars).trim();
  const text = applyVars(String(tpl.plain_text_body ?? ""), vars);
  const html = applyVars(String(tpl.html_body ?? ""), vars).trim();
  if (!subject || !text.trim()) return null;
  return { subject, text, html: html || undefined };
}
