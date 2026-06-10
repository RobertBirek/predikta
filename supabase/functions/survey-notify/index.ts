// Powiadomienia e-mail o ankietach (SMTP).
// Wywoływane przez panel admina po utworzeniu/aktywacji ankiety — powiadamia
// wszystkich użytkowników o nowej ankiecie do wypełnienia.
// BEZPIECZEŃSTWO: caller musi mieć uprawnienie surveys.manage; lista odbiorców
// (aktywni użytkownicy) ustalana jest serwerowo z bazy.
// Wysyłka jest best-effort (nie blokuje powiadomień in-app).

import { corsPreflight, jsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient } from "../_shared/supabaseAdmin.ts";
import { sendMail } from "../_shared/smtpMailer.ts";
import { renderTemplate } from "../_shared/emailTemplate.ts";

const MAX_RECIPIENTS = 200;

async function resolveUserEmails(admin: ReturnType<typeof createServiceClient>): Promise<string[]> {
  const { data: profiles } = await admin
    .from("profiles")
    .select("user_id")
    .eq("account_status", "active")
    .is("deleted_at", null)
    .limit(MAX_RECIPIENTS);

  const userIds = (profiles ?? []).map((p) => p.user_id).slice(0, MAX_RECIPIENTS);
  const emails: string[] = [];
  for (const id of userIds) {
    const { data } = await admin.auth.admin.getUserById(id);
    const email = data?.user?.email;
    if (email) emails.push(email);
  }
  return [...new Set(emails)];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return corsPreflight();

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "Unauthorized" }, 401);

    const caller = createCallerClient(authHeader);
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return jsonResponse({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => null) as { survey_id?: string } | null;
    const surveyId = body?.survey_id;
    if (!surveyId) return jsonResponse({ error: "survey_id wymagane" }, 400);

    const admin = createServiceClient();

    const { data: canManage } = await caller.rpc("has_permission", {
      _user_id: user.id,
      _permission: "surveys.manage",
    });
    if (canManage !== true) return jsonResponse({ error: "Forbidden" }, 403);

    const { data: survey, error: surveyError } = await admin
      .from("surveys")
      .select("id, title, description")
      .eq("id", surveyId)
      .maybeSingle();
    if (surveyError) throw surveyError;
    if (!survey) return jsonResponse({ error: "Ankieta nie istnieje" }, 404);

    const userEmails = await resolveUserEmails(admin);
    const vars = { title: survey.title, description: survey.description || "" };

    const tpl = await renderTemplate(admin, "survey_new", vars);
    const subject = tpl?.subject ?? `[Ankiety] Nowa ankieta: ${survey.title}`;
    const text = tpl?.text ?? (
      `Pojawiła się nowa ankieta do wypełnienia: "${survey.title}".\n\n`
      + `${survey.description ? survey.description + "\n\n" : ""}`
      + `Zaloguj się do panelu i otwórz sekcję Ankiety, aby wypełnić.`
    );
    const html = tpl?.html;

    let sentCount = 0;
    const reasons: string[] = [];
    for (const to of userEmails) {
      const r = await sendMail(admin, { to, subject, text, html });
      if (r.sent) sentCount++;
      else if (r.reason) reasons.push(r.reason);
    }

    await admin.from("audit_logs").insert({
      user_id: user.id,
      action: "survey.email_notified",
      entity_type: "survey",
      entity_id: survey.id,
      details: { recipients: userEmails.length, sent: sentCount, reasons: [...new Set(reasons)] },
    });

    return jsonResponse({ sent: sentCount > 0, recipients: userEmails.length, sent_count: sentCount });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    return jsonResponse({ sent: false, reason: message }, 500);
  }
});
